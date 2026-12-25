import { DAY_MS } from "@/shared/lib/dates-pure";
// Reglas puras de la ocasión (ADR-006, ADR-035): ciclo de vida y ventana de check-in.

export const OCCASION_KINDS = ["ACTIVITY", "ASSEMBLY", "EDITION_SESSION"] as const;
export const ASSEMBLY_KINDS = ["ORDINARY", "BOARD_ELECTION", "RUNOFF"] as const;
export const OCCASION_CATEGORIES = [
  "INTEGRATION",
  "ATHLETIC_MATCH",
  "COMMITTEE_MEETING",
  "TALK",
  "WORKSHOP",
  "SOCIAL",
  "OTHER",
  "INDUCTION",
] as const;
export const OCCASION_STATUSES = ["DRAFT", "OPEN", "CLOSED", "CANCELLED"] as const;

export type OccasionKind = (typeof OCCASION_KINDS)[number];
export type AssemblyKind = (typeof ASSEMBLY_KINDS)[number];
export type OccasionCategory = (typeof OCCASION_CATEGORIES)[number];
export type OccasionStatus = (typeof OCCASION_STATUSES)[number];

/** Una asamblea citada con menos de tres días hábiles (Regl. art. 15 par. 1; ADR-060). */
export function isShortNotice(createdAt: Date, startsAt: Date): boolean {
  let cursor = new Date(createdAt);
  let counted = 0;
  while (counted < 3) {
    cursor = new Date(cursor.getTime() + DAY_MS);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      counted += 1;
    }
  }
  return startsAt < cursor;
}

const TRANSITIONS: Record<OccasionStatus, readonly OccasionStatus[]> = {
  DRAFT: ["OPEN", "CANCELLED"],
  OPEN: ["CLOSED", "CANCELLED"],
  CLOSED: ["CANCELLED"],
  CANCELLED: [],
};

export function canTransitionOccasion(from: OccasionStatus, to: OccasionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export type WindowState = "NOT_OPEN" | "OPEN" | "CLOSED";

/** Estado de la ventana de check-in frente al reloj del servidor (ADR-020). */
export function windowState(
  occasion: { checkInOpensAt: Date; checkInClosesAt: Date },
  now: Date,
): WindowState {
  if (now < occasion.checkInOpensAt) {
    return "NOT_OPEN";
  }
  if (now >= occasion.checkInClosesAt) {
    return "CLOSED";
  }
  return "OPEN";
}

export interface WindowConfig {
  opensMinutesBefore: number;
  closesMinutesAfter: number;
}

/** Ventana por defecto alrededor del inicio (`checkin.defaultWindow`). */
export function defaultWindow(
  startsAt: Date,
  config: WindowConfig,
): { checkInOpensAt: Date; checkInClosesAt: Date } {
  return {
    checkInOpensAt: new Date(startsAt.getTime() - config.opensMinutesBefore * 60_000),
    checkInClosesAt: new Date(startsAt.getTime() + config.closesMinutesAfter * 60_000),
  };
}

/** Un líder abre por sí mismo solo las ocasiones sin puntos; las que dan GH Points las abre GH. */
export function canOpenOccasion(
  actor: { isAdmin: boolean },
  occasion: { points: number },
): boolean {
  return actor.isAdmin || occasion.points === 0;
}

/** Cancelarla revierte GH Points ya entregados: antes se vuelve a verificar la identidad. */
export function cancelRevokesPoints(occasion: { points: number; approvedCount: number }): boolean {
  return occasion.points > 0 && occasion.approvedCount > 0;
}

/** Una ocasión abierta cuya ventana venció hace más de `hours` horas se cierra sola. */
export function isAutoCloseDue(
  occasion: { status: OccasionStatus; checkInClosesAt: Date },
  now: Date,
  hours: number,
): boolean {
  return (
    occasion.status === "OPEN" &&
    now.getTime() - occasion.checkInClosesAt.getTime() >= hours * 3_600_000
  );
}
