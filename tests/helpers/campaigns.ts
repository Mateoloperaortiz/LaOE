import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import {
  createCampaignAs,
  createTemplate,
  scheduleCampaignAs,
  updatePreferencesAs,
} from "@/modules/comms";
import { setConfig } from "@/modules/system";
import { seedMember, seedSegment } from "../factories";
import { deferred } from "./locks";

/**
 * Deja el lote de las campañas en `value` correos por minuto. Va por el comando `setConfig` y no por
 * `seedConfig` de la fábrica: el comando le avisa a la caché de configuración de este proceso, y una
 * fila escrita por debajo dejaría al envío leyendo el lote de antes.
 */
export function setPerMinute(value: number): Promise<void> {
  return runCommand(SYSTEM_ACTOR, (ctx) => setConfig(ctx, "campaigns.perMinute", value));
}

export interface Recipient {
  id: string;
  email: string;
}

export async function seedRecipient(firstName: string): Promise<Recipient> {
  const email = `${firstName.toLowerCase()}@eafit.edu.co`;
  return { id: await seedMember(email, { firstName }), email };
}

/** Las personas a las que les llega una campaña, siempre las mismas y en el mismo orden: seis de tope. */
export async function seedRecipients(size: number): Promise<[Recipient, ...Recipient[]]> {
  const recipients: [Recipient, ...Recipient[]] = [await seedRecipient("Ana")];
  for (const name of ["Beto", "Caro", "Dani", "Eli", "Fede"].slice(0, size - 1)) {
    recipients.push(await seedRecipient(name));
  }
  return recipients;
}

export interface CampaignParts {
  templateId: string;
  segmentId: string;
}

/** La plantilla y el segmento de una campaña a todas las personas; `suffix` distingue los de una segunda. */
export async function seedCampaignParts(suffix = ""): Promise<CampaignParts> {
  const segmentId = await seedSegment(`Todos${suffix}`);
  const { id: templateId } = await runCommand(SYSTEM_ACTOR, (ctx) =>
    createTemplate(ctx, {
      slug: `novedades${suffix}`,
      name: `Novedades${suffix}`,
      subject: "Novedades para {nombre}",
      body: "Hola **{nombre}**.\n\n[Mi OE]({url}/app)",
    }),
  );
  return { templateId, segmentId };
}

/** Crea una campaña y la programa para `at`. */
export async function scheduleCampaignAt(
  at: Date,
  parts: CampaignParts,
  name = "Novedades",
): Promise<string> {
  const { id } = await createCampaignAs(SYSTEM_ACTOR, { name, ...parts });
  await scheduleCampaignAs(SYSTEM_ACTOR, id, at);
  return id;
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

/** La persona apaga los correos de campaña y deja los demás avisos como nacen. */
export function optOutOfCampaigns(personId: string): Promise<void> {
  return updatePreferencesAs(
    { personId, ip: null },
    {
      emailCampaigns: false,
      pushAnnouncements: true,
      pushPoints: true,
      pushReminders: true,
      pushWordle: true,
      pushGamerStreak: false,
    },
  );
}
