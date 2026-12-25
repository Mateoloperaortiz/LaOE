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
