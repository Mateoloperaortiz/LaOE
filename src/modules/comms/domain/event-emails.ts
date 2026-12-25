import type { EventPayload } from "@/domain-events/define";
import type { permanenceDecided } from "@/domain-events/permanence";
import { listMailingRefs } from "@/modules/people";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { renderHtml, renderPlain, splitTitleBody } from "@/shared/copy/render";
import { siteUrl } from "@/shared/lib/site-url";
import { type SendReceipt, sendTransactionalEmail } from "./send";
import { UNSUBSCRIBE_SLOT } from "./templates-pure";
import { unlessAnonymized } from "./unless-anonymized";

/** El pie legal (T-208) de un correo que no lleva enlace de baja. */
function plainMailFooter(): { text: string; html: string } {
  const text = t("T-208").replace(UNSUBSCRIBE_SLOT, "").trim();
  return { text, html: `<p style="color:#666;font-size:12px">${renderHtml(text)}</p>` };
}

interface EventEmail {
  personId: string;
  to: string;
  /** El texto «Título · cuerpo» del inventario, ya con sus valores: el título es el asunto. */
  copy: string;
  dedupeKey: string;
  link?: { label: string; url: string };
}

/**
 * El correo de un evento sale una sola vez (ADR-115): su clave tiene que ser la misma en cada reintento.
 * Quien lo llama lo envuelve en `unlessAnonymized`, porque el registro que evita el reenvío se borra al
 * anonimizar (ADR-116).
 */
export async function sendEventEmail({
  personId,
  to,
  copy,
  dedupeKey,
  link,
}: EventEmail): Promise<SendReceipt> {
  const { title: subject, body } = splitTitleBody(copy);
  const footer = plainMailFooter();
  const linkText = link ? `${link.label}: ${link.url}\n\n` : "";
  const linkHtml = link ? `<p><a href="${link.url}">${link.label}</a></p>` : "";
  return sendTransactionalEmail(
    {
      personId,
      to,
      subject,
      text: `${renderPlain(body)}\n\n${linkText}${footer.text}`,
      html: `<p>${renderHtml(body)}</p>${linkHtml}${footer.html}`,
    },
    new Date(),
    { dedupeKey },
  );
}

/**
 * Resultado de permanencia por correo: solo la fila por persona y solo cuando cumple (T-202). Prueba
 * (T-203) y salida (T-204) esperan el texto de GH.
 */
export async function emailPermanenceOutcome(
  payload: EventPayload<typeof permanenceDecided>,
): Promise<SendReceipt | null> {
  if (payload.committeeId || payload.decision !== "CONTINUES") {
    return null;
  }
  const term = await getTerm(payload.termId);
  if (!term) {
    return null;
  }
  return unlessAnonymized(payload.personId, async () => {
    const ref = (await listMailingRefs([payload.personId])).get(payload.personId);
    if (!ref || ref.anonymized) {
      return null;
    }
    return sendEventEmail({
      personId: payload.personId,
      to: ref.email,
      copy: t("T-202", { término: term.code }),
      dedupeKey: `permanence-outcome:${payload.termId}`,
      link: { label: t("T-699"), url: siteUrl("/app/permanencia") },
    });
  });
}
