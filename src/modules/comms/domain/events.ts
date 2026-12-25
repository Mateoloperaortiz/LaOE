import type { NotificationKind } from "@/domain-events/comms";
import type { announcementPushRequested } from "@/domain-events/content";
import type { callOpened, recognitionGranted, requestDecided } from "@/domain-events/crm";
import type { EventPayload } from "@/domain-events/define";
import type { accessGrantIssued } from "@/domain-events/identity";
import type {
  badgeUnlocked,
  challengeCompleted,
  challengePublished,
  challengeRejected,
  checkinApproved,
} from "@/domain-events/participation";
import { markAnnouncementPushSent } from "@/modules/content";
import { balanceFor } from "@/modules/participation";
import { listActiveMemberRefs, listTermCommitteeMembers } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { splitTitleBody } from "@/shared/copy/render";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { committeeAudience, membersAudience } from "./audiences";
import { countSentNotifications } from "./messages";
import { type DeliveryStats, deliverNotification, emptyDeliveryStats } from "./notify";

// Push por evento (ADR-038): cada evento de dominio se traduce a una notificación del bus con su
// texto del inventario (14-copy §6), su URL, su tipo y su clave de deduplicación.

async function notify(
  kind: NotificationKind,
  personIds: string[],
  text: string,
  url: string,
  dedupeKey: string,
  options: { tag?: string; inbox?: false } = {},
): Promise<DeliveryStats> {
  if (personIds.length === 0) {
    return emptyDeliveryStats();
  }
  const { title, body } = splitTitleBody(text);
  return deliverNotification({
    kind,
    recipients: personIds.map((personId) => ({ personId })),
    title,
    body,
    url,
    dedupeKey,
    ...options,
  });
}

export async function pushAnnouncement(
  payload: EventPayload<typeof announcementPushRequested>,
): Promise<DeliveryStats> {
  const audience = payload.committeeId
    ? await committeeAudience(payload.committeeId)
    : await membersAudience();
  const dedupeKey = `announcement:${payload.announcementId}`;
  const stats = await notify(
    "ANNOUNCEMENT",
    audience,
    t("T-180", { "título del anuncio": payload.title, "primera línea": payload.excerpt }),
    payload.url,
    dedupeKey,
    { tag: `announcement-${payload.announcementId}` },
  );
  await markAnnouncementPushSent(payload.announcementId, await countSentNotifications(dedupeKey));
  return stats;
}

export async function pushPointsCredited(
  payload: EventPayload<typeof checkinApproved>,
): Promise<DeliveryStats | null> {
  if (payload.points <= 0 || payload.source === "IMPORT") {
    return null;
  }
  const total = await balanceFor(payload.personId, payload.termId);
  return notify(
    "POINTS",
    [payload.personId],
    t("T-181", { n: payload.points, actividad: payload.occasionTitle, total }),
    "/app/gh-points",
    `points:${payload.occasionId}:${payload.personId}`,
  );
}

/** Va además del correo T-205. */
export async function pushRequestDecided(
  payload: EventPayload<typeof requestDecided>,
): Promise<DeliveryStats> {
  const [approved, rejected] = tList("T-195");
  return notify(
    "TRANSACTIONAL",
    [payload.personId],
    t("T-189", {
      tipo: payload.kindLabel,
      decisión: payload.status === "APPROVED" ? approved : rejected,
    }),
    "/app/solicitudes",
    `request:${payload.requestId}`,
  );
}

/**
 * Se emitió un enlace de acceso para esta persona (T-2132, ADR-051). Transaccional, porque es la única
 * forma de que se entere si lo pidió alguien más. Sin el id del evento falla: la clave sería la misma
 * para todos sus enlaces y el primer aviso taparía los siguientes (ADR-116).
 */
export async function pushAccessGrantIssued(
  payload: EventPayload<typeof accessGrantIssued>,
  eventId: string,
): Promise<DeliveryStats> {
  if (eventId.trim() === "") {
    throw new Error("El aviso del enlace de acceso llegó sin el id de su evento");
  }
  return notify(
    "TRANSACTIONAL",
    [payload.personId],
    t("T-2132"),
    "/app/ajustes",
    `access-grant:${payload.personId}:${eventId}`,
    // Un aviso sobre el acceso a la cuenta no se guarda en el centro (ADR-166).
    { inbox: false },
  );
}

export async function pushCallOpened(
  payload: EventPayload<typeof callOpened>,
): Promise<DeliveryStats> {
  const closingDate = formatDate(new Date(payload.closesAt));
  const text =
    payload.capacity && payload.capacity > 0
      ? t("T-190", { convocatoria: payload.title, cupo: payload.capacity, fecha: closingDate })
      : t("T-194", { convocatoria: payload.title, fecha: closingDate });
  return notify(
    "ANNOUNCEMENT",
    await membersAudience(),
    text,
    `/app/convocatorias/${payload.callId}`,
    `call:${payload.callId}`,
  );
}

export async function pushRecognition(
  payload: EventPayload<typeof recognitionGranted>,
): Promise<DeliveryStats> {
  return notify(
    "ANNOUNCEMENT",
    await committeeAudience(payload.committeeId),
    t("T-192", { nombre: payload.personName, comité: payload.committeeName }),
    payload.committeeSlug ? `/app/comites/${payload.committeeSlug}` : "/app/comites",
    `recognition:${payload.recognitionId}`,
  );
}

/** Recorta un valor interpolado para que el push quepa en sus límites (título 40, cuerpo 120). */
function clip(value: string, max = 60): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Una audiencia que este código no conozca queda vacía: es preferible a avisarle a toda la OE. */
async function challengeAudience({
  audience,
  audienceCommitteeIds,
  termId,
}: EventPayload<typeof challengePublished>): Promise<string[]> {
  const members = (await listActiveMemberRefs({ includeHonorary: true })).filter(
    (ref) => !ref.anonymized,
  );
  const idsWhere = (belongs: (ref: (typeof members)[number]) => boolean) =>
    members.filter(belongs).map((ref) => ref.personId);
  switch (audience) {
    case "ALL":
      return idsWhere(() => true);
    case "NEW":
      return idsWhere((ref) => ref.firstTermId === termId);
    case "VETERAN":
      return idsWhere((ref) => ref.firstTermId !== termId);
    case "COMMITTEES": {
      const roster = (await listTermCommitteeMembers(termId)).filter((row) =>
        audienceCommitteeIds.includes(row.committeeId),
      );
      const inCommittee = new Set(roster.map((row) => row.personId));
      return idsWhere((ref) => inCommittee.has(ref.personId));
    }
    default:
      return [];
  }
}

export async function pushChallengePublished(
  payload: EventPayload<typeof challengePublished>,
): Promise<DeliveryStats> {
  return notify(
    "POINTS",
    await challengeAudience(payload),
    t("T-2566", {
      reto: clip(payload.title),
      fecha: formatDateTime(new Date(payload.closesAt)),
    }),
    `/app/gh-points/retos/${payload.challengeId}`,
    `challenge:${payload.challengeId}`,
  );
}

export async function pushChallengeCompleted(
  payload: EventPayload<typeof challengeCompleted>,
): Promise<DeliveryStats> {
  const total = await balanceFor(payload.personId, payload.termId);
  return notify(
    "POINTS",
    [payload.personId],
    t("T-2567", {
      n: payload.points,
      reto: clip(payload.challengeTitle),
      total,
    }),
    `/app/gh-points/retos/${payload.challengeId}`,
    `challenge:${payload.participationId}`,
  );
}

/** La clave lleva sufijo para no tapar el aviso de una aprobación. */
export async function pushChallengeRejected(
  payload: EventPayload<typeof challengeRejected>,
): Promise<DeliveryStats> {
  return notify(
    "POINTS",
    [payload.personId],
    t("T-2568", {
      reto: clip(payload.challengeTitle),
      motivo: clip(payload.reason, 80),
    }),
    `/app/gh-points/retos/${payload.challengeId}`,
    `challenge:${payload.participationId}:rejected`,
  );
}

/** Los logros históricos de la conciliación no notifican. */
export async function pushBadgeUnlocked(
  payload: EventPayload<typeof badgeUnlocked>,
): Promise<DeliveryStats | null> {
  if (payload.historical) {
    return null;
  }
  return notify(
    "POINTS",
    [payload.personId],
    t("T-2569", { insignia: clip(payload.name), nivel: payload.level }),
    "/app/gh-points/coleccion",
    `badge:${payload.achievementId}`,
  );
}
