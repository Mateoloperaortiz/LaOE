import type { MembershipRef } from "@/modules/people";
import {
  APP_TIME_ZONE,
  addDays,
  atHourIn,
  dateKeyIn,
  daysBetween,
  mondayOf,
  zonedInputToUtc,
} from "@/shared/lib/dates-pure";
import type {
  BadgeFamily,
  BoosterKind,
  BoosterState,
  BoosterStoredStatus,
  CampaignPercent,
  ChallengeAudience,
  ChallengeState,
  ChallengeStoredStatus,
  MemberChallengeStatus,
  ParticipationStatus,
  PersonalPercent,
  RewardBreakdown,
  RewardCaps,
} from "../gamification-types";
import { ELIGIBLE_STATUSES } from "./check-in-pure";
import type { OccasionCategory, OccasionKind } from "./occasion-pure";

// Reglas puras de la gamificación (ADR-067): sin I/O. Las claves de día y semana usan el día civil
// de Colombia.

/**
 * Premio de una participación o de un check-in impulsado: `pct` se topa en +100 %, el extra se
 * redondea hacia abajo y el cupo disponible cubre primero la base. La campaña se atribuye antes
 * que el booster personal, que solo se consume si aporta puntos por encima de ella.
 */
export function computeReward(input: {
  base: number;
  personalPercent: PersonalPercent;
  campaignPercent: 0 | CampaignPercent;
  usedDaily: number;
  usedWeekly: number;
  caps: RewardCaps;
  /** CHECKIN: la base ya la acredita creditCheckIn fuera del cupo; solo el extra consume tope. */
  baseCountsTowardCap?: boolean;
}): RewardBreakdown {
  const baseCounts = input.baseCountsTowardCap !== false;
  const pct = Math.min(input.personalPercent + input.campaignPercent, 100);
  const extraRequested = Math.floor((input.base * pct) / 100);
  const remaining = Math.max(
    0,
    Math.min(input.caps.daily - input.usedDaily, input.caps.weekly - input.usedWeekly),
  );
  const baseGranted = baseCounts ? Math.min(input.base, remaining) : 0;
  const extraGranted = Math.min(extraRequested, remaining - baseGranted);
  const campaignOnly = Math.floor((input.base * input.campaignPercent) / 100);
  const personalConsumed = input.personalPercent > 0 && extraGranted > campaignOnly;
  const capped = extraGranted < extraRequested || (baseCounts && baseGranted < input.base);
  return {
    base: input.base,
    personalPercent: input.personalPercent,
    campaignPercent: input.campaignPercent,
    extraRequested,
    baseGranted,
    extraGranted,
    personalConsumed,
    capped,
  };
}

export function boosterPercent(kind: BoosterKind): 50 | 100 {
  return kind === "PLUS_100" ? 100 : 50;
}

/** El booster que da una insignia; las del Wordle no dan. */
export function badgeBoosterKind(badge: {
  family: BadgeFamily;
  level: number;
}): BoosterKind | null {
  if (badge.family === "PALABRA_A_PALABRA") return null;
  return badge.level >= 3 ? "PLUS_100" : "PLUS_50";
}

/**
 * "AAAA-MM-DD" del día civil de `at` en Colombia. Es el único cálculo del día de la
 * gamificación: la clave de los topes diarios y el `day` de las partidas (ADR-119).
 */
export function dayKeyFor(at: Date): string {
  return dateKeyIn(APP_TIME_ZONE, at);
}

/** El primer día de la biblioteca de juegos (ADR-075): su edición 1. */
export const GAMES_FIRST_DAY = "2026-09-18";

/**
 * El número de edición de los juegos de un día ("AAAA-MM-DD"), contado desde que abrió la
 * biblioteca, como el número del Wordle del NYT. Un día anterior a la biblioteca no tiene edición:
 * devuelve 0.
 */
export function gameEditionFor(day: string): number {
  return Math.max(0, daysBetween(GAMES_FIRST_DAY, day) + 1);
}

/**
 * Instante (ISO) en que empieza el día civil siguiente a `day`. Recibe el día y no el instante porque
 * una partida vencida anuncia el día que siguió al suyo, no el que sigue a hoy.
 */
export function nextDayAt(day: string): string {
  return atHourIn(APP_TIME_ZONE, addDays(day, 1), 0).toISOString();
}

/** Lunes de la semana local que contiene `at`, como "AAAA-MM-DD". */
export function weekKeyFor(at: Date): string {
  return mondayOf(dayKeyFor(at));
}

/** Estado visible del reto: `SCHEDULED` antes de abrir, `CLOSED` desde `closesAt`. */
export function challengeState(
  row: { status: ChallengeStoredStatus; opensAt: Date; closesAt: Date },
  now: Date,
): ChallengeState {
  if (row.status === "DRAFT") return "DRAFT";
  if (row.status === "CANCELLED") return "CANCELLED";
  if (row.opensAt > now) return "SCHEDULED";
  return row.closesAt > now ? "OPEN" : "CLOSED";
}

/**
 * Estado del reto para el miembro (lista T-2410). `SENT` nunca sale de aquí: es la confirmación
 * transitoria del cliente. Un reto programado se muestra disponible con su fecha de apertura.
 */
export function memberChallengeStatus(
  state: ChallengeState,
  participation: { status: ParticipationStatus } | null,
): MemberChallengeStatus {
  if (participation) {
    const { status } = participation;
    return status === "PENDING" || status === "COMPLETED" ? status : "REJECTED";
  }
  return state === "OPEN" || state === "SCHEDULED" ? "AVAILABLE" : "EXPIRED";
}

/** Elegibilidad por público congelado: la membresía elegible es la misma regla del check-in. */
export function audienceIncludes(
  challenge: {
    termId: string;
    audience: ChallengeAudience;
    audienceCommitteeIds: string[];
  },
  member: (MembershipRef & { committeeIds: readonly string[] }) | null,
): boolean {
  if (!member || !ELIGIBLE_STATUSES.includes(member.status)) {
    return false;
  }
  switch (challenge.audience) {
    case "ALL":
      return true;
    case "NEW":
      return member.firstTermId === challenge.termId;
    case "VETERAN":
      return member.firstTermId !== challenge.termId;
    case "COMMITTEES":
      return member.committeeIds.some((id) => challenge.audienceCommitteeIds.includes(id));
  }
}

/** Calificación en servidor: aprueba si aciertos × 100 ≥ passPercent × total, sin flotantes. */
export function gradeTrivia(
  answers: readonly number[],
  correct: readonly number[],
  passPercent: number,
): { score: number; total: number; passed: boolean } {
  const total = correct.length;
  const score = correct.filter((answer, index) => answers[index] === answer).length;
  return { score, total, passed: score * 100 >= passPercent * total };
}

/** Actividad voluntaria: cuenta para "En parche" aunque no dé puntos (ADR-067). */
export function isVoluntaryOccasion(row: {
  kind: OccasionKind;
  category: OccasionCategory;
}): boolean {
  return (
    (row.kind === "ACTIVITY" || row.kind === "EDITION_SESSION") &&
    row.category !== "COMMITTEE_MEETING" &&
    row.category !== "INDUCTION"
  );
}

/** Si un reto admite un booster: por abrir o abierto, y con puntos. */
export function challengeTakesBooster(challenge: {
  state: ChallengeState;
  basePoints: number;
}): boolean {
  return (
    (challenge.state === "OPEN" || challenge.state === "SCHEDULED") && challenge.basePoints > 0
  );
}

/** Si una ocasión admite un booster o una campaña: voluntaria y con puntos. */
export function occasionTakesBoost(row: {
  kind: OccasionKind;
  category: OccasionCategory;
  points: number;
}): boolean {
  return isVoluntaryOccasion(row) && row.points > 0;
}

/** Los boosters emitidos en un término vencen a las 23:59:59.999 de su `endsOn` en Colombia. */
export function boosterExpiresAt(term: { endsOn: string }): Date {
  return new Date(zonedInputToUtc(`${term.endsOn}T23:59`, APP_TIME_ZONE).getTime() + 59_999);
}

/** `EXPIRED` es derivado: un AVAILABLE con `expiresAt` pasado; un RESERVED espera su revisión. */
export function boosterState(
  row: { status: BoosterStoredStatus; expiresAt: Date },
  now: Date,
): BoosterState {
  return row.status === "AVAILABLE" && row.expiresAt <= now ? "EXPIRED" : row.status;
}
