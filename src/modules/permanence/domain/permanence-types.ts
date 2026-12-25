import type { AssemblyKind, OccasionKind } from "@/modules/participation";
import type { MembershipStatus } from "@/modules/people";
import type { Computation, Rule, WorkGroupKind } from "./params";

// Los hechos que entran al cálculo de permanencia y los resultados que salen de él.

export const CONDITIONS = ["ACTIVE", "NEW", "PROBATION", "TRANSFER"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const FINAL_STATES = ["CUMPLE", "PRUEBA", "NO_CUMPLE"] as const;
export type FinalState = (typeof FINAL_STATES)[number];
export const COMPLIANCE_STATES = ["EN_CAMINO", "EN_RIESGO", "NO_ALCANZA", ...FINAL_STATES] as const;
export type PermanenceState = (typeof COMPLIANCE_STATES)[number];

export const EVALUATIONS = ["PENDING", "GOOD", "INSUFFICIENT"] as const;
export type Evaluation = (typeof EVALUATIONS)[number];

export const ASSEMBLY_KINDS = [
  "ORDINARY",
  "BOARD_ELECTION",
  "RUNOFF",
] as const satisfies readonly AssemblyKind[];

/** Lo que el cierre decide de un comité y lo que decide de la persona. */
export const COMMITTEE_DECISIONS = ["CONTINUES", "PROBATION", "EXIT_COMMITTEE"] as const;
export type CommitteeDecision = (typeof COMMITTEE_DECISIONS)[number];
export const PERSON_DECISIONS = ["CONTINUES", "EXIT_OE"] as const;
export type PersonDecision = (typeof PERSON_DECISIONS)[number];
export const DECISION_KINDS = [...COMMITTEE_DECISIONS, "EXIT_OE"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export interface PermanenceConfig {
  thresholds: { active: number; new: number; probation: number; transfer: number };
  /** Puntos por debajo del umbral que aún dejan en prueba, por condición (ADR-060). */
  probationMargins: { active: number; new: number; probation: number; transfer: number };
  evaluationWindowDays: number;
  warningDays: number;
}

export interface TermLike {
  id: string;
  code: string;
  semester: number;
  startsOn: string;
  endsOn: string;
  requiredOrdinaryAssemblies: number;
  /** Valores nominales de cada tabla (ADR-027): una tabla sin criterios vale su nominal como posible. */
  generalNominal: number;
  committeeNominal: number;
  pointsClosedAt: Date | null;
  permanenceClosedAt: Date | null;
}

export interface OccasionFact {
  id: string;
  title: string;
  location: string;
  kind: OccasionKind;
  assemblyKind: AssemblyKind | null;
  category: string;
  committeeId: string | null;
  newMembersOnly: boolean;
  startsAt: Date;
  status: "DRAFT" | "OPEN" | "CLOSED" | "CANCELLED";
}

export interface GroupFact {
  id: string;
  kind: WorkGroupKind;
  code: string | null;
  name: string;
  evaluatorIds: string[];
  /** Un macroevento cuenta una sola vez aunque conserve varios GT históricos. */
  macroeventId?: string | null;
}

export interface TermFacts {
  term: TermLike;
  config: PermanenceConfig;
  rules: Rule[];
  occasions: OccasionFact[];
  groups: GroupFact[];
}

export interface CommitteeFact {
  committeeId: string;
  roleCode: string;
  transferredIn: boolean;
  /** Prueba fijada solo para este comité; la de toda la persona va en PersonFacts. */
  probation: boolean;
  reportAsVeteran?: boolean;
  joinedAt: Date | null;
  leftAt: Date | null;
}

interface GroupMembershipFact {
  groupId: string;
  evaluation: Evaluation;
  leftAt: Date | null;
  evaluatedById: string | null;
  evaluatedAt: Date | null;
  note: string | null;
}

export interface AssemblyRequirementFact {
  requiredOrdinary: number;
  requiresBoardElection: boolean;
  requiresRunoff: boolean;
  requiredRunoffs?: number | undefined;
}

export interface PersonFacts {
  personId: string;
  status: MembershipStatus;
  isNew: boolean;
  /** Prueba en todos los comités (roster o ADMIN sin comité); la de un comité va en cada CommitteeFact. */
  probation: boolean;
  committees: CommitteeFact[];
  /** Ids de las ocasiones con check-in aprobado. */
  attended: ReadonlySet<string>;
  /** Ids de las ocasiones con excusa válida aceptada: no cuentan como falta. */
  excused: ReadonlySet<string>;
  /** Falta grave más otra sanción vivas al cerrar: el cierre propone la expulsión. */
  expulsionWarning: boolean;
  groupMemberships: GroupMembershipFact[];
  leaderScores: Array<{ ruleId: string; value: number; note: string | null; scoredAt: Date }>;
  credits: Array<{ ruleId: string; value: number; reason: string }>;
  bonuses: Array<CriterionBonus & { ruleId: string }>;
  assemblyRequirement: AssemblyRequirementFact;
}

export interface UpcomingOccasion {
  occasionId: string;
  title: string;
  location: string;
  startsAt: string;
}

export interface GroupStanding {
  groupId: string;
  name: string;
  /**
   * Con qué tipo entra un grupo que cumple el criterio por equivalencia (ADR-071). Nulo si es el
   * propio, y en snapshots anteriores a esa decisión.
   */
  equivalentKind: WorkGroupKind | null;
  evaluation: Evaluation;
  evaluatorIds: string[];
}

export type CriterionDetail =
  | {
      type: "CHECKIN_COUNT";
      attended: number;
      perUnit: number;
      occurred: number;
      upcoming: UpcomingOccasion[];
      opportunities: number | null;
    }
  | {
      type: "CHECKIN_THRESHOLD";
      attended: number;
      minCount: number;
      occurred: number;
      upcoming: UpcomingOccasion[];
      opportunities: number | null;
    }
  | { type: "CHECKIN_RATE"; attended: number; held: number; future: number; rate: number }
  | {
      type: "GROUP_EVALUATED";
      groups: GroupStanding[];
      goodCount: number;
      pendingCount: number;
      tier: number | null;
    }
  | {
      type: "COMPOSITE";
      attended: number;
      minCount: number;
      eitherEvidence?: boolean | undefined;
      upcoming: UpcomingOccasion[];
      group: GroupStanding | null;
    }
  | {
      type: "LEADER_SCORE";
      value: number | null;
      note: string | null;
      scoredAt: string | null;
      mandatory: boolean;
    }
  | { type: "MANUAL"; credited: number | null; reason: string | null };

interface CriterionBonus {
  id: string;
  value: number;
  reason: string;
}

export interface CriterionResult {
  ruleId: string;
  key: string;
  label: string;
  computation: Computation;
  weight: number;
  achieved: number;
  remaining: number;
  detail: CriterionDetail;
  bonusBreakdown?:
    | {
        baseAchieved: number;
        grants: Array<CriterionBonus & { applied: number }>;
      }
    | undefined;
}

export interface CommitteeResult {
  committeeId: string;
  transferredIn: boolean;
  condition: Condition;
  threshold: number;
  committeeTotal: number;
  committeeMax: number;
  total: number;
  remaining: number;
  margin: number;
  state: PermanenceState;
  finalState: FinalState;
  criteria: CriterionResult[];
}

export interface MandatoryView {
  required: {
    ordinary: number;
    boardElection: boolean;
    runoff: boolean;
    runoffCount?: number | undefined;
  };
  attended: {
    ordinary: number;
    boardElection: boolean;
    runoff: boolean;
    runoffCount?: number | undefined;
  };
  met: boolean;
  missing: AssemblyKind[];
  /** Obligatorias perdidas; cada vuelta exige su propia asistencia o excusa. */
  lost: AssemblyKind[];
  /** Tipos de obligatoria con una excusa aceptada. */
  excused: AssemblyKind[];
  upcoming: Array<UpcomingOccasion & { assemblyKind: AssemblyKind }>;
  /** Inducción de nuevos (Regl. art. 48; ADR-060): informa, no expulsa. */
  induction: { required: boolean; attended: boolean; excused: boolean; pending: boolean };
}

export interface PersonPermanence {
  personId: string;
  status: MembershipStatus;
  isNew: boolean;
  probation: boolean;
  expulsionWarning: boolean;
  /** Solo se evalúa a activos con al menos un comité vivo. */
  evaluated: boolean;
  general: CriterionResult[];
  generalTotal: number;
  generalMax: number;
  results: CommitteeResult[];
  mandatory: MandatoryView;
}

/** Lo que un snapshot guarda del resultado de una persona: la parte general y la de cada comité. */
export interface SnapshotResults {
  general: CriterionResult[];
  results: CommitteeResult[];
}
