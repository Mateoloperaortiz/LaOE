import { stripAccents } from "@/shared/lib/accents";
import { civilNoon } from "@/shared/lib/dates-pure";
import { quoteFeedback, quoteReviewer, supplierAspect, supplierExperience } from "../schema";

export const QUOTE_STATES = ["PENDING", "CHANGES", "REVIEWED"] as const;
export const QUOTE_REVIEWERS = quoteReviewer.enumValues;
export const QUOTE_FEEDBACK = quoteFeedback.enumValues;
export const SUPPLIER_ASPECTS = supplierAspect.enumValues;
export const SUPPLIER_EXPERIENCES = supplierExperience.enumValues;

export function quoteState(
  reviews: readonly {
    role: (typeof QUOTE_REVIEWERS)[number];
    feedback: (typeof QUOTE_FEEDBACK)[number];
  }[],
): (typeof QUOTE_STATES)[number] {
  if (reviews.some((entry) => entry.feedback === "CHANGES")) return "CHANGES";
  return QUOTE_REVIEWERS.every((role) => reviews.some((entry) => entry.role === role))
    ? "REVIEWED"
    : "PENDING";
}

/** Tres semanas civiles, sin adelantar ni retrasar un día por el huso del navegador. */
export function quoteCheckDate(eventOn: string) {
  const day = civilNoon(eventOn);
  day.setUTCDate(day.getUTCDate() - 21);
  return day;
}

export function supplierKey(value: string) {
  return stripAccents(value).trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
}

/** Permite enlaces de archivo, nunca una URL cualquiera, una invitación o un redireccionador.
 * No se sigue el enlace en el servidor ni se copian sus parámetros en la auditoría. */
export function quoteSupportUrl(raw: string): string | null {
  if (raw.length > 4096 || !/^https:\/\//i.test(raw) || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (["teams.microsoft.com", "teams.cloud.microsoft"].includes(url.hostname)) {
      if (!hasSafeFilePath(url) || !/^\/l\/file\/[^/]+\/?$/i.test(decodeURIComponent(url.pathname)))
        return null;
      for (const [key, value] of url.searchParams) {
        if (key.toLowerCase() === "objecturl" && !isSharePointFile(new URL(value))) return null;
      }
      return url.href;
    }
    return isSharePointFile(url) ? url.href : null;
  } catch {
    return null;
  }
}

function hasSafeFilePath(url: URL) {
  if (url.username || url.password || url.port || url.protocol !== "https:") return false;
  const path = decodeURIComponent(url.pathname);
  return !(
    path.includes("\\") ||
    path.includes("//") ||
    /\p{Cc}/u.test(path) ||
    /\/(redirect|download|guestaccess)\.aspx/i.test(path)
  );
}

function isSharePointFile(url: URL): boolean {
  return (
    hasSafeFilePath(url) &&
    /^[a-z0-9][a-z0-9-]*\.sharepoint\.com$/.test(url.hostname) &&
    /^\/(?:sites|teams|personal|:[a-z]:\/[a-z])\/[^/]+\/.+/i.test(url.pathname)
  );
}
