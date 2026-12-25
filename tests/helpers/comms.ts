import { registerHandler } from "@/jobs/registry";
import { saveSubscriptionAs, type setPushSenderForTests } from "@/modules/comms";
import type { MailMessage, MailTransport } from "@/shared/adapters/mail";
import type { PushPayload } from "@/shared/adapters/pusher";
import { deferred, queuedForLock } from "./locks";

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

/** Un servicio de push que acepta todo y le pasa a `note` el dispositivo y el aviso de cada envío. */
export function acceptPushes(
  note: (endpoint: string, payload: PushPayload) => void,
): NonNullable<Parameters<typeof setPushSenderForTests>[0]> {
  return async (subscription, payload) => {
    note(subscription.endpoint, payload);
    return { ok: true, statusCode: 201 };
  };
}

/** Un servicio de push que acepta todo y deja en `inbox` el dispositivo de cada envío. */
export const pushInto = (inbox: string[]) =>
  acceptPushes((endpoint) => {
    inbox.push(endpoint);
  });

/** Qué hace el proveedor con cada correo, en orden de llegada: devuelve su id, espera o lo rechaza. */
export type MailAccept = (mail: MailMessage, call: number) => string | Promise<string>;

/**
 * Un proveedor de correo que deja en `inbox` lo que aceptó, en el orden en que salió, y cuenta en
 * `calls` todo lo que le llegó, también lo que rechazó.
 */
export function mailInto(
  inbox: MailMessage[],
  accept: MailAccept | null = null,
  name: MailTransport["name"] = "resend",
): MailTransport & { readonly calls: number } {
  let calls = 0;
  return {
    name,
    get calls() {
      return calls;
    },
    async send(mail) {
      calls += 1;
      const id = accept ? await accept(mail, calls) : `${name}_${calls}`;
      inbox.push(mail);
      return { id };
    },
  };
}

/** Una compuerta del proveedor: `hold` avisa que un correo llegó y lo retiene hasta `release`. */
export function mailGate() {
  const reached = deferred<void>();
  const released = deferred<void>();
  return {
    reached: reached.promise,
    hold: () => {
      reached.resolve();
      return released.promise;
    },
    release: () => released.resolve(),
  };
}

/** Espera a que `sending` deje un correo retenido en la compuerta; si termina antes, no hay escenario. */
export function untilHeld(
  gate: ReturnType<typeof mailGate>,
  sending: Promise<unknown>,
): Promise<void> {
  return Promise.race([
    gate.reached,
    sending.then((outcome) => {
      throw new Error(`El envío terminó sin dejar un correo en vuelo: ${outcome}`);
    }),
  ]);
}

/**
 * Corre `meanwhile` con un correo de `sending` retenido en `gate` y suelta al proveedor cuando
 * `meanwhile` ya hizo lo que podía: terminó, o espera un candado de quien envía. Espera a los dos,
 * también si uno falla, y después propaga el rechazo.
 */
export async function whileMailHeld(
  gate: ReturnType<typeof mailGate>,
  sending: Promise<unknown>,
  meanwhile: () => Promise<unknown>,
): Promise<void> {
  const running = [sending];
  try {
    await untilHeld(gate, sending);
    const other = meanwhile();
    running.push(other);
    await queuedForLock(1, other);
  } finally {
    gate.release();
    await Promise.allSettled(running);
  }
  await Promise.all(running);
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
