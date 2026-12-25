import { getDb } from "@/db/client";
import {
  campaignStart,
  creativeUploadExpires,
  notificationRequested,
  sportSurfaceRegistered,
} from "@/domain-events/comms";
import { announcementPushRequested } from "@/domain-events/content";
import { callOpened, recognitionGranted, requestDecided } from "@/domain-events/crm";
import type { DomainEventDefinition, EventPayload } from "@/domain-events/define";
import { accessGrantIssued } from "@/domain-events/identity";
import {
  badgeUnlocked,
  challengeCompleted,
  challengePublished,
  challengeRejected,
  checkinApproved,
  sportsMatchUpdated,
} from "@/domain-events/participation";
import { membershipChanged, personAdmitted, personAnonymized } from "@/domain-events/people";
import { permanenceDecided } from "@/domain-events/permanence";
import { getEnv } from "@/env";
import { type JobContext, onEvent, registerHandler } from "@/jobs/registry";
import { purgeIfMembershipEnded } from "@/modules/people";
import { deleteObject } from "@/shared/adapters/storage";
import { t, tList } from "@/shared/copy";
import { renderHtml, renderPlain, splitTitleBody } from "@/shared/copy/render";
import { runCampaignTick } from "./domain/campaign-batch";
import {
  emailPermanenceOutcome,
  plainMailFooter,
  pushAccessGrantIssued,
  pushAnnouncement,
  pushBadgeUnlocked,
  pushCallOpened,
  pushChallengeCompleted,
  pushChallengePublished,
  pushChallengeRejected,
  pushPointsCredited,
  pushRecognition,
  pushRequestDecided,
} from "./domain/events";
import { deleteInboxFor, pruneInbox, recordInbox } from "./domain/inbox";
import { deleteMessagesFor } from "./domain/messages";
import { type DeliveryStats, deliverNotification } from "./domain/notify";
import { deletePreferencesFor } from "./domain/preferences";
import { sendTransactionalEmail } from "./domain/send";
import { deliverSportSurfaces } from "./domain/sport-surfaces";
import { deleteSubscriptionsFor } from "./domain/subscriptions";
import { unlessAnonymized } from "./domain/unless-anonymized";

// Handlers de comms (ADR-037, ADR-038).

/**
 * Las cuentas llevan el código con que respondió el servicio de push (`deviceFailures`), nunca el
 * endpoint ni las claves del dispositivo (ADR-118).
 */
function logDelivery(ctx: JobContext, stats: DeliveryStats, deliveredMessage: string): void {
  if (stats.failed === 0 && stats.retryableDevices === 0) {
    ctx.log.info(stats, deliveredMessage);
    return;
  }
  ctx.log.warn(stats, "push sin entregar");
  if (stats.retryableDevices > 0) {
    // El poller reintenta el evento con su backoff; el bus ya confirmó cada resultado, así que los
    // éxitos y los rechazos permanentes no se vuelven a enviar (ADR-144).
    throw new Error("Push pendiente por un rechazo transitorio del servicio");
  }
}

/** El push de un evento; `push` responde `null` cuando ese evento no se le avisa a nadie. */
function pushOnEvent<Definition extends DomainEventDefinition>(
  definition: Definition,
  push: (payload: EventPayload<Definition>, eventId: string) => Promise<DeliveryStats | null>,
  deliveredMessage: string,
): void {
  onEvent(definition, async (payload, ctx) => {
    const stats = await push(payload, ctx.id);
    if (stats) {
      logDelivery(ctx, stats, deliveredMessage);
    }
  });
}

// El bus: cualquier módulo emite `notification.requested`. Si el aviso ya venció lo decide el reloj del
// poller (ADR-122).
onEvent(notificationRequested, async (payload, ctx) => {
  const stats = await deliverNotification(payload, ctx.now);
  if (stats.expired > 0) {
    // Sin la persona ni la clave del aviso, que en algunos trae su id: el evento ya va en `outboxId`.
    ctx.log.warn(
      { kind: payload.kind, expiresAt: payload.expiresAt, expired: stats.expired },
      "notificación vencida: no se entrega",
    );
    return;
  }
  logDelivery(ctx, stats, "notificación entregada");
});

pushOnEvent(announcementPushRequested, pushAnnouncement, "push del anuncio entregado");
pushOnEvent(checkinApproved, pushPointsCredited, "push de puntos entregado");
pushOnEvent(callOpened, pushCallOpened, "push de convocatoria entregado");
// La titular se entera de que se emitió un enlace para su cuenta aunque el enlace se lo hayan
// entregado a otra persona (ADR-051, amenaza aceptada).
pushOnEvent(accessGrantIssued, pushAccessGrantIssued, "push del enlace de acceso entregado");
pushOnEvent(recognitionGranted, pushRecognition, "push de reconocimiento entregado");
pushOnEvent(challengePublished, pushChallengePublished, "push de reto publicado entregado");
pushOnEvent(challengeCompleted, pushChallengeCompleted, "push de reto completado entregado");
pushOnEvent(challengeRejected, pushChallengeRejected, "push de reto rechazado entregado");
pushOnEvent(badgeUnlocked, pushBadgeUnlocked, "push de insignia entregado");

onEvent(permanenceDecided, async (payload, ctx) => {
  // «Tu semestre en la OE» se abre al cerrar la permanencia (ADR-173). La fila sin comité es la de la
  // persona.
  if (payload.committeeId === null) {
    const [title, body] = tList("T-4964");
    await recordInbox(payload.personId, {
      kind: "ANNOUNCEMENT",
      title,
      body,
      href: "/app/semestre",
      dedupeKey: `semestre:${payload.termId}`,
    });
  }
  const receipt = await emailPermanenceOutcome(payload);
  if (receipt) {
    ctx.log.info(
      { status: receipt.status, provider: receipt.provider },
      "resultado de permanencia enviado",
    );
  }
});

// Campañas: el programado `campaigns` encola un tick por minuto; "Enviar ahora" emite
// `campaign.start` para no esperar al minuto. Los dos corren la misma rutina.
async function campaignTick(ctx: JobContext): Promise<void> {
  const result = await runCampaignTick();
  if (result.started > 0 || result.sent > 0) {
    ctx.log.info(result, "campañas procesadas");
  }
}

registerHandler("comms.campaign-tick", (_payload, ctx) => campaignTick(ctx));
onEvent(campaignStart, (_payload, ctx) => campaignTick(ctx));

// El centro de avisos conserva 90 días (ADR-166).
registerHandler("comms.prune", async (_payload, ctx) => {
  const deleted = await pruneInbox();
  ctx.log.info({ deleted }, "avisos vencidos borrados");
});

// Al salir de la OE se borran suscripciones y preferencias (ADR-030), si la baja sigue vigente
// cuando corre el evento: uno atrasado no se lleva las de quien volvió.
onEvent(membershipChanged, async ({ personId, to }, ctx) => {
  if (to !== "INACTIVE") {
    return;
  }
  const purged = await purgeIfMembershipEnded(personId, async (command) => ({
    subscriptions: await deleteSubscriptionsFor(command.tx, personId),
    preferences: await deletePreferencesFor(command.tx, personId),
  }));
  if (!purged) {
    ctx.log.info({ personId }, "baja atrasada: la persona ya volvió y conserva sus avisos");
    return;
  }
  ctx.log.info({ personId, ...purged }, "comunicaciones depuradas al salir");
});

// Anonimizar borra además los mensajes: no son historia institucional.
onEvent(personAnonymized, async ({ personId }, ctx) => {
  const subscriptions = await deleteSubscriptionsFor(getDb(), personId);
  const preferences = await deletePreferencesFor(getDb(), personId);
  const messages = await deleteMessagesFor(personId);
  const inbox = await deleteInboxFor(personId);
  ctx.log.info(
    { personId, subscriptions, preferences, messages, inbox },
    "comunicaciones anonimizadas",
  );
});

/**
 * El correo de un evento sale una sola vez (ADR-115): su clave es el id de la fila del outbox, el mismo
 * en cada reintento. Quien lo llama lo envuelve en `unlessAnonymized`, porque el registro que evita el
 * reenvío se borra al anonimizar (ADR-116).
 */
async function sendEventEmail(
  ctx: JobContext,
  personId: string,
  to: string,
  code: "T-200" | "T-205",
  values: Record<string, string>,
) {
  const { title: subject, body } = splitTitleBody(t(code, values));
  const footer = plainMailFooter();
  return sendTransactionalEmail(
    {
      personId,
      to,
      subject,
      text: `${renderPlain(body)}\n\n${footer.text}`,
      html: `<p>${renderHtml(body)}</p>${footer.html}`,
    },
    new Date(),
    { dedupeKey: `event:${ctx.id}:${code}` },
  );
}

onEvent(personAdmitted, async ({ personId, email, firstName, committees }, ctx) => {
  const receipt = await unlessAnonymized(personId, () =>
    sendEventEmail(ctx, personId, email, "T-200", {
      nombre: firstName || t("T-1056"),
      url: `${getEnv().APP_URL}/ingresar`,
      comités: committees.join(", "),
    }),
  );
  if (!receipt) {
    ctx.log.info({ personId }, "bienvenida sin enviar: la persona ya fue anonimizada");
    return;
  }
  ctx.log.info(
    { personId, status: receipt.status, provider: receipt.provider },
    "bienvenida enviada",
  );
});

onEvent(requestDecided, async (payload, ctx) => {
  const { personId, email, firstName, kindLabel, status, reason } = payload;
  // El estado viaja como texto (ADR-084): uno que este código no conozca no se comunica como «no
  // aprobada».
  if (status !== "APPROVED" && status !== "REJECTED") {
    ctx.log.warn({ personId, status }, "solicitud decidida con un estado desconocido; no se avisa");
    return;
  }
  const [aprobó, noAprobó] = tList("T-1061");
  const delivered = await unlessAnonymized(personId, async () => {
    const receipt = await sendEventEmail(ctx, personId, email, "T-205", {
      nombre: firstName || t("T-1056"),
      tipo: kindLabel,
      decisión: status === "APPROVED" ? aprobó : noAprobó,
      motivo: reason ? ` ${t("T-1062", { motivo: reason })}` : "",
    });
    return { receipt, stats: await pushRequestDecided(payload) };
  });
  if (!delivered) {
    ctx.log.info(
      { personId },
      "respuesta a la solicitud sin enviar: la persona ya fue anonimizada",
    );
    return;
  }
  ctx.log.info(
    { personId, status: delivered.receipt.status, provider: delivered.receipt.provider },
    "respuesta a la solicitud enviada",
  );
  logDelivery(ctx, delivered.stats, "push de la solicitud entregado");
});

onEvent(creativeUploadExpires, async ({ key }) => {
  await deleteObject(key);
});

onEvent(sportsMatchUpdated, ({ matchId }, ctx) => deliverSportSurfaces(matchId, ctx.now));
onEvent(sportSurfaceRegistered, ({ matchId, deviceId }, ctx) =>
  deliverSportSurfaces(matchId, ctx.now, deviceId),
);
