import { type NotificationRequested, notificationRequestedSchema } from "@/domain-events/comms";
import { sendNativePush } from "@/shared/adapters/native-push";
import {
  buildPushPayload,
  isPushConfigured,
  type PushOutcome,
  type PushPayload,
  sendPush,
} from "@/shared/adapters/pusher";
import { t, tList } from "@/shared/copy";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { logger } from "@/shared/log";
import { notificationExpired, shouldDeliver } from "./delivery-pure";
import { recordInbox } from "./inbox";
import { findRecordedMessage, listAlreadyNotified } from "./messages";
import { listPreferencesFor } from "./preferences";
import { lockPushNotification, reservePushDeliveries, sendPushDelivery } from "./push-deliveries";
import {
  canAddressDevice,
  listSubscriptionsForPeople,
  type SubscriptionRecord,
  type SubscriptionRef,
} from "./subscriptions";
import { unlessAnonymized } from "./unless-anonymized";

// Entrega del bus de notificaciones (ADR-038). Sin VAPID el proveedor es `console`, como el mailer de
// consola.

type PushSender = (subscription: SubscriptionRecord, payload: PushPayload) => Promise<PushOutcome>;

interface PushProvider {
  name: "webpush" | "console";
  send: PushSender;
}

let senderOverride: PushSender | undefined;

/** Solo para pruebas: reemplaza el envío real (undefined vuelve al del entorno). */
export function setPushSenderForTests(sender: PushSender | undefined): void {
  senderOverride = sender;
}

function resolveProvider(): PushProvider {
  if (senderOverride) {
    return { name: "webpush", send: senderOverride };
  }
  if (isPushConfigured()) {
    return {
      name: "webpush",
      send: (subscription, payload) => {
        if (!subscription.p256dh || !subscription.auth)
          throw new Error("Suscripción web incompleta");
        return sendPush(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
        );
      },
    };
  }
  return {
    name: "console",
    send: async (subscription, payload) => {
      logger.info(
        { push: { host: hostOf(subscription.endpoint), ...buildPushPayload(payload) } },
        "push (consola)",
      );
      return { ok: true, statusCode: 200 };
    },
  };
}

/** Solo el host: el endpoint completo es la credencial del dispositivo (ADR-118). */
function hostOf(endpoint: string): string {
  return URL.canParse(endpoint) ? new URL(endpoint).host : "ilegible";
}

/** La clave de `deviceFailures` para un servicio de push que no respondió. */
const NO_RESPONSE = "sin respuesta";

export interface DeliveryStats {
  sent: number;
  failed: number;
  alreadySent: number;
  skippedByPreference: number;
  withoutDevice: number;
  removedDevices: number;
  /** Dispositivos con rechazo transitorio: el handler deja el evento para el backoff del poller. */
  retryableDevices: number;
  /** Destinatarios de un aviso que ya había vencido cuando tocó entregarlo (ADR-122). */
  expired: number;
  /** Dispositivos que no recibieron el aviso, por el código con que respondió el servicio de push. */
  deviceFailures: Record<string, number>;
}

export function emptyDeliveryStats(): DeliveryStats {
  return {
    sent: 0,
    failed: 0,
    alreadySent: 0,
    skippedByPreference: 0,
    withoutDevice: 0,
    removedDevices: 0,
    retryableDevices: 0,
    expired: 0,
    deviceFailures: {},
  };
}

/** Lo que comparten los envíos de un mismo aviso. */
interface PushJob {
  request: NotificationRequested;
  provider: PushProvider;
  now: Date;
  stats: DeliveryStats;
}

/**
 * La casa solo le escribe a un servicio de push conocido (ADR-113), también al enviar: una fila
 * guardada antes de esa regla puede traer cualquier dirección. No se borra, porque no enviar se deshace
 * sumando el servicio a la lista.
 */
function addressableDevices(personId: string, stored: SubscriptionRef[]): SubscriptionRef[] {
  const unknown = stored.filter((device) => !canAddressDevice(device));
  if (unknown.length > 0) {
    logger.warn(
      { personId, hosts: unknown.map((device) => hostOf(device.endpoint)) },
      "push: dispositivo fuera de PUSH_SERVICES, no se le envía",
    );
  }
  return stored.filter(canAddressDevice);
}

function sendToDevice(
  device: SubscriptionRecord,
  payload: PushPayload,
  provider: PushProvider,
): Promise<PushOutcome> {
  if (!device.nativePlatform) return provider.send(device, payload);
  // APNs y FCM reciben contenido legible. Los detalles y los enlaces personales permanecen en la casa;
  // la pantalla los obtiene tras autenticar al titular.
  const nativePayload = { title: t("T-1173"), body: tList("T-4884")[0], url: "/app/avisos" };
  if (senderOverride) return senderOverride(device, nativePayload);
  if (!device.nativeToken) throw new Error("Dispositivo nativo incompleto");
  return sendNativePush(device.nativePlatform, device.nativeToken, nativePayload);
}

/**
 * Envía el aviso a los dispositivos de una persona y responde en qué cuenta cae. La reserva inicial y
 * cada dispositivo retienen a la persona por separado (ADR-144): cada resultado confirma antes del
 * siguiente envío, sin pedir otra conexión mientras hay una tomada.
 */
async function pushToPerson(
  { request, provider, now, stats }: PushJob,
  personId: string,
  payload: PushPayload,
  devices: SubscriptionRef[],
): Promise<"sent" | "failed" | "alreadySent" | "withoutDevice"> {
  const { dedupeKey } = request;
  const progress = await unlessAnonymized(personId, async (tx) => {
    await lockPushNotification(tx, personId, dedupeKey);
    if ((await listAlreadyNotified([personId], dedupeKey, tx)).has(personId)) {
      return "already" as const;
    }
    return reservePushDeliveries(
      tx,
      {
        personId,
        channel: "PUSH",
        kind: request.kind,
        subject: payload.title,
        status: "FAILED",
        provider: devices.some((d) => d.nativePlatform !== null) ? "push" : provider.name,
        dedupeKey,
      },
      devices.map((device) => device.id),
    );
  });
  if (progress === null) return "withoutDevice";
  if (progress === "already") return "alreadySent";
  for (const receipt of progress.deliveries) {
    if (!receipt.retryable) continue;
    const attempt = await unlessAnonymized(personId, async (tx) => {
      await lockPushNotification(tx, personId, dedupeKey);
      return sendPushDelivery(
        tx,
        personId,
        progress.messageId,
        receipt.id,
        (device) => sendToDevice(device, payload, provider),
        now,
      );
    });
    if (!attempt) continue;
    const { outcome } = attempt;
    stats.removedDevices += attempt.removed;
    if (!outcome.ok) {
      const key = outcome.statusCode === null ? NO_RESPONSE : String(outcome.statusCode);
      stats.deviceFailures[key] = (stats.deviceFailures[key] ?? 0) + 1;
      if (attempt.retryable) stats.retryableDevices += 1;
    }
  }
  const recorded = await findRecordedMessage(personId, dedupeKey);
  // Anonimizada entre dispositivos: su limpieza ya se llevó el mensaje.
  if (!recorded) return "withoutDevice";
  return recorded.status === "SENT" ? "sent" : "failed";
}

export async function deliverNotification(raw: unknown, now = new Date()): Promise<DeliveryStats> {
  const request = notificationRequestedSchema.parse(raw);
  const stats = emptyDeliveryStats();
  // Se mira una sola vez (ADR-122): un pedido que arranca a tiempo termina de enviarse aunque el
  // instante llegue a mitad del recorrido. El rastro del vencido lo deja quien llama.
  if (notificationExpired(request.expiresAt, now)) {
    stats.expired = request.recipients.length;
    return stats;
  }
  const personIds = uniqueIds(request.recipients.map((item) => item.personId));
  const [already, preferences, subscriptions] = await Promise.all([
    listAlreadyNotified(personIds, request.dedupeKey),
    listPreferencesFor(personIds),
    listSubscriptionsForPeople(personIds, now),
  ]);
  const job: PushJob = { request, provider: resolveProvider(), now, stats };
  const { kind, title, body, url, tag, dedupeKey } = request;
  const payload = buildPushPayload({ title, body, url, ...(tag ? { tag } : {}) });

  for (const recipient of request.recipients) {
    const { personId } = recipient;
    if (already.has(personId)) {
      stats.alreadySent += 1;
      continue;
    }
    already.add(personId);
    // El centro de avisos lo guarda aunque el push no salga (ADR-166). Lleva el enlace general del
    // pedido, nunca el propio de la persona: el de una encuesta trae su token, que la casa solo guarda
    // cifrado.
    if (request.inbox !== false) {
      await recordInbox(personId, { kind, title, body, href: url, dedupeKey });
    }
    const flags = preferences.get(personId);
    if (flags && !shouldDeliver(kind, flags)) {
      stats.skippedByPreference += 1;
      continue;
    }
    const devices = addressableDevices(personId, subscriptions.get(personId) ?? []);
    if (devices.length === 0) {
      stats.withoutDevice += 1;
      continue;
    }
    const personal = recipient.url ? { ...payload, url: recipient.url } : payload;
    stats[await pushToPerson(job, personId, personal, devices)] += 1;
  }
  return stats;
}
