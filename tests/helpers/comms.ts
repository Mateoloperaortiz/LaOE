import { registerHandler } from "@/jobs/registry";
import { saveSubscriptionAs, type setPushSenderForTests } from "@/modules/comms";
import type { MailMessage, MailTransport } from "@/shared/adapters/mail";

/** Lo que comparten las pruebas de avisos: un dispositivo, un proveedor de mentira y un vecino que falla. */

export const DEVICE_KEYS = { p256dh: "p".repeat(32), auth: "a".repeat(16) };

export const fcmEndpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;

/** La persona activa los avisos en un dispositivo sintético. */
export function subscribeDevice(
  personId: string,
  endpoint: string,
  userAgent: string | null = null,
  now?: Date,
) {
  return saveSubscriptionAs(
    { personId, ip: null },
    { endpoint, keys: DEVICE_KEYS },
    userAgent,
    now,
  );
}

/** Un servicio de push que acepta todo y deja en `inbox` el dispositivo de cada envío. */
export function pushInto(
  inbox: string[],
): NonNullable<Parameters<typeof setPushSenderForTests>[0]> {
  return async (subscription) => {
    inbox.push(subscription.endpoint);
    return { ok: true, statusCode: 201 };
  };
}

/** Qué hace el proveedor con cada correo, en orden de llegada: devuelve su id, espera o lo rechaza. */
export type MailAccept = (mail: MailMessage, call: number) => string | Promise<string>;

/** Un proveedor de correo que deja en `inbox` lo que aceptó, en el orden en que salió. */
export function mailInto(
  inbox: MailMessage[],
  accept: MailAccept | null = null,
  name: MailTransport["name"] = "resend",
): MailTransport {
  let calls = 0;
  return {
    name,
    async send(mail) {
      calls += 1;
      const id = accept ? await accept(mail, calls) : `${name}_${calls}`;
      inbox.push(mail);
      return { id };
    },
  };
}

/**
 * Un vecino al final de la cadena de esos eventos: importar el drenado ya registró los handlers de los
 * módulos, así que corre después de ellos. Falla las próximas `failures` veces y cuenta las que corrió.
 */
export function flakyNeighbour() {
  const neighbour = {
    failures: 0,
    runs: 0,
    listen(...events: { type: string }[]) {
      for (const { type } of events) {
        registerHandler(type, async () => {
          neighbour.runs += 1;
          if (neighbour.failures > 0) {
            neighbour.failures -= 1;
            throw new Error("vecino caído");
          }
        });
      }
    },
    reset() {
      neighbour.failures = 0;
      neighbour.runs = 0;
    },
  };
  return neighbour;
}
