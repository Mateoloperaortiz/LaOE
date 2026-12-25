import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import {
  createCampaignAs,
  createTemplate,
  scheduleCampaignAs,
  updatePreferencesAs,
} from "@/modules/comms";
import { setConfig } from "@/modules/system";
import { seedMember, seedSegment } from "../factories";

/**
 * Va por el comando `setConfig` y no por `seedConfig` de la fábrica: el comando le avisa a la caché
 * de configuración de este proceso, y una fila escrita por debajo dejaría al envío leyendo el lote
 * de antes.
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

/** Siempre las mismas personas y en el mismo orden; seis como máximo. */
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

/** `suffix` distingue la plantilla y el segmento de una segunda campaña. */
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

export async function scheduleCampaignAt(
  at: Date,
  parts: CampaignParts,
  name = "Novedades",
): Promise<string> {
  const { id } = await createCampaignAs(SYSTEM_ACTOR, { name, ...parts });
  await scheduleCampaignAs(SYSTEM_ACTOR, id, at);
  return id;
}

/** Los demás avisos quedan como nacen. */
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
