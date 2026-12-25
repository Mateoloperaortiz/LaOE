import { isUnder } from "@/shared/lib/internal-path";

/** El icono de cada espacio de la Operación (ADR-159); el cliente lo traduce a su glifo. */
export type AdminSpaceIcon =
  | "people"
  | "committees"
  | "admission"
  | "communication"
  | "participation"
  | "permanence"
  | "finance"
  | "macroevents"
  | "board"
  | "system";

export interface AdminNavGroup {
  id: string;
  label: string;
  icon?: AdminSpaceIcon;
  items: { href: string; label: string }[];
}

/** Un único destino: la ruta más específica, con frontera de segmento. */
export function activeAdminHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter((href) => pathname === href || (href !== "/admin" && isUnder(pathname, href)))
    .sort((a, b) => b.length - a.length)[0];
}
