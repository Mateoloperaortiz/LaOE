import type { appointment } from "../schema";

// Los tipos de cargo (ADR-034, ADR-057). Viven aparte, sin dependencias, para que los lean
// `appointments` y `sanctions` sin cerrar un ciclo entre ellos (ADR-110).

/** En el orden de T-444. */
export const APPOINTMENT_KINDS = [
  "PRESIDENT",
  "VP_GH",
  "VP_PUBLIC_RELATIONS",
  "VP_ADMIN",
  "VP_FINANCE",
  "VP_COMMUNICATIONS",
  "GH_HEAD",
  "GH_DIRECTOR",
  "MACROEVENT_DIRECTOR",
  "OTHER",
] as const satisfies readonly (typeof appointment.$inferSelect)["kind"][];
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];

/** Los seis cargos de la junta, en el orden de los Estatutos (art. 21). */
export const BOARD_SEATS = [
  "PRESIDENT",
  "VP_ADMIN",
  "VP_FINANCE",
  "VP_PUBLIC_RELATIONS",
  "VP_COMMUNICATIONS",
  "VP_GH",
] as const satisfies readonly AppointmentKind[];
export type BoardSeat = (typeof BOARD_SEATS)[number];

export function isBoardSeat(kind: string): kind is BoardSeat {
  return BOARD_SEATS.some((seat) => seat === kind);
}
