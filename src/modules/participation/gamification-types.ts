// Contrato serializable de la gamificación (ADR-067): sin `server-only`, lo pueden leer las páginas.

export const CHALLENGE_KINDS = ["PRESENTIAL", "TRIVIA", "EVIDENCE"] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number];
/** El premio de un reto; la base de datos lo limita igual. */
export const CHALLENGE_MAX_BASE_POINTS = 20;
export const TRIVIA_MAX_QUESTIONS = 5;
/** Las de cada pregunta. */
export const TRIVIA_MAX_OPTIONS = 6;
/** Orden de la lista T-2411. */
export const CHALLENGE_AUDIENCES = ["ALL", "NEW", "VETERAN", "COMMITTEES"] as const;
export type ChallengeAudience = (typeof CHALLENGE_AUDIENCES)[number];
/** Lo que persiste `challenge.status`; el resto se deriva de la ventana con `challengeState`. */
export type ChallengeStoredStatus = "DRAFT" | "PUBLISHED" | "CANCELLED";
/** Orden de la lista T-2511. */
export const CHALLENGE_STATES = ["DRAFT", "SCHEDULED", "OPEN", "CLOSED", "CANCELLED"] as const;
export type ChallengeState = (typeof CHALLENGE_STATES)[number];
export type ParticipationStatus = "PENDING" | "COMPLETED" | "REJECTED" | "ANNULLED";
/** Lo que ve el miembro; SENT es transitorio del cliente tras enviar. Orden de la lista T-2410. */
export const MEMBER_CHALLENGE_STATES = [
  "AVAILABLE",
  "SENT",
  "PENDING",
  "COMPLETED",
  "REJECTED",
  "EXPIRED",
] as const;
export type MemberChallengeStatus = (typeof MEMBER_CHALLENGE_STATES)[number];

/** Motivo de rechazo de una entrega del miembro (trivia o evidencia). */
export type SubmitDenial =
  | "DISABLED"
  | "NOT_FOUND"
  | "NOT_OPEN"
  | "NOT_ELIGIBLE"
  | "ALREADY"
  | "TERM_CLOSED"
  | "INVALID_INPUT"
  | "REQUEST_CONFLICT"
  | "INCOMPLETE";

/** Respuesta serializable de las acciones de entrega: nunca la fila cruda de la base. */
export type ChallengeSubmitReply =
  | {
      ok: true;
      status: MemberChallengeStatus;
      score?: number;
      total?: number;
      points?: number;
      reason?: string | null;
    }
  | { ok: false; reason: SubmitDenial };
export const BOOSTER_KINDS = ["PLUS_50", "PLUS_100"] as const;
export type BoosterKind = (typeof BOOSTER_KINDS)[number];
export type BoosterStoredStatus = "AVAILABLE" | "RESERVED" | "CONSUMED" | "REVOKED";
/** EXPIRED se deriva: un AVAILABLE con `expiresAt` pasado. Orden de la lista T-2455. */
export const BOOSTER_STATES = [
  "AVAILABLE",
  "RESERVED",
  "CONSUMED",
  "EXPIRED",
  "REVOKED",
] as const satisfies readonly (BoosterStoredStatus | "EXPIRED")[];
export type BoosterState = (typeof BOOSTER_STATES)[number];
/** A qué se apunta un booster o una campaña: un reto o una ocasión. */
export type BoosterTarget = { challengeId: string } | { occasionId: string };
export type RewardSource = "CHALLENGE" | "CHECKIN";
/** Orden de la lista T-2534. */
export const CAMPAIGN_PERCENTS = [25, 50, 100] as const;
export type CampaignPercent = (typeof CAMPAIGN_PERCENTS)[number];
export type PersonalPercent = 0 | 50 | 100;
/** Orden de la lista T-2473. */
export const BADGE_FAMILIES = [
  "EN_PARCHE",
  "EXPLORADOR",
  "RELAMPAGO",
  "PALABRA_A_PALABRA",
  "SPECIAL",
] as const;
export type BadgeFamily = (typeof BADGE_FAMILIES)[number];

export interface RewardCaps {
  daily: number;
  weekly: number;
}

export interface RewardBreakdown {
  base: number;
  personalPercent: PersonalPercent;
  campaignPercent: 0 | CampaignPercent;
  extraRequested: number;
  baseGranted: number;
  extraGranted: number;
  /** El booster personal solo se consume si aporta puntos por encima de la campaña. */
  personalConsumed: boolean;
  capped: boolean;
}

/** Lo que el miembro ve del premio de su reto. */
export interface MemberReward {
  base: number;
  extra: number;
  capped: boolean;
  /** Pidió booster y la campaña o el tope lo cubrieron: quedó disponible (T-2437). */
  boosterReturned: boolean;
}

/** Lo que se entregó o, si todavía no, lo que vale el reto. */
export const challengePrize = (card: { basePoints: number; rewardPoints?: number | null }) =>
  card.rewardPoints ?? card.basePoints;
