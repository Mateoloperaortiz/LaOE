import {
  APP_TIME_ZONE,
  addDays,
  dateKeyIn,
  daysBetween,
  midpointDay,
} from "@/shared/lib/dates-pure";
import type { AppliesTo, Computation, OccasionFilter, Rule, WorkGroupKind } from "./params";

// Cálculo de permanencia sin I/O (ADR-025 a ADR-028, ADR-036 regla 4): recibe reglas y hechos y
// devuelve, por persona, el desglose general, un resultado por comité y las asambleas obligatorias.
// Todo lo que se muestra o se decide sale de aquí; el snapshot solo persiste el resultado.

type Condition = "ACTIVE" | "NEW" | "PROBATION" | "TRANSFER";
type OpenState = "EN_CAMINO" | "EN_RIESGO" | "NO_ALCANZA";
export type FinalState = "CUMPLE" | "PRUEBA" | "NO_CUMPLE";
export type PermanenceState = OpenState | FinalState;
type MembershipStatus = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";
type Evaluation = "PENDING" | "GOOD" | "INSUFFICIENT";
type AssemblyKindName = "ORDINARY" | "BOARD_ELECTION" | "RUNOFF";
export type DecisionKind = "CONTINUES" | "PROBATION" | "EXIT_COMMITTEE" | "EXIT_OE";

export interface PermanenceConfig {
  thresholds: { active: number; new: number; probation: number; transfer: number };
  /** Puntos por debajo del umbral que aún dejan en prueba, por condición (ADR-060 regla 1). */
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
  kind: "ACTIVITY" | "ASSEMBLY" | "EDITION_SESSION";
  assemblyKind: AssemblyKindName | null;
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
  /** Prueba fijada solo para este comité (ADR-060 regla 2); la de toda la persona va en PersonFacts. */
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
  /** Ids de las ocasiones con excusa válida aceptada (ADR-060 regla 5): no cuentan como falta. */
  excused: ReadonlySet<string>;
  /** Falta grave más otra sanción vivas al cerrar (ADR-060 regla 6): el cierre propone la expulsión. */
  expulsionWarning: boolean;
  groupMemberships: GroupMembershipFact[];
  leaderScores: Array<{ ruleId: string; value: number; note: string | null; scoredAt: Date }>;
  credits: Array<{ ruleId: string; value: number; reason: string }>;
  bonuses: Array<CriterionBonus & { ruleId: string }>;
  assemblyRequirement: AssemblyRequirementFact;
}

interface UpcomingOccasion {
  occasionId: string;
  title: string;
  location: string;
  startsAt: string;
}

type CriterionDetail =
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
      groups: Array<{
        groupId: string;
        name: string;
        /** Nulo cuando el grupo es del tipo del criterio, y en snapshots anteriores a ADR-071. */
        equivalentKind: WorkGroupKind | null;
        evaluation: Evaluation;
        evaluatorIds: string[];
      }>;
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
      group: {
        groupId: string;
        name: string;
        equivalentKind: WorkGroupKind | null;
        evaluation: Evaluation;
        evaluatorIds: string[];
      } | null;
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

/** Quiénes evaluaron los grupos que aparecen en un resultado, sin repetir. */
export function resultEvaluatorIds(result: {
  general: readonly CriterionResult[];
  results: readonly Pick<CommitteeResult, "criteria">[];
}): string[] {
  const criteria = [...result.general, ...result.results.flatMap((item) => item.criteria)];
  const ids = criteria.flatMap(({ detail }) => {
    if (detail.type === "GROUP_EVALUATED") return detail.groups.flatMap((g) => g.evaluatorIds);
    return detail.type === "COMPOSITE" ? (detail.group?.evaluatorIds ?? []) : [];
  });
  return [...new Set(ids)];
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
  missing: AssemblyKindName[];
  /** Obligatorias perdidas; cada vuelta exige su propia asistencia o excusa. */
  lost: AssemblyKindName[];
  /** Tipos de obligatoria con una excusa aceptada (ADR-060 regla 5). */
  excused: AssemblyKindName[];
  upcoming: Array<UpcomingOccasion & { assemblyKind: AssemblyKindName }>;
  /** Inducción de nuevos (Regl. art. 48; ADR-060 regla 13): informa, no expulsa. */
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

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Día civil de Colombia (AAAA-MM-DD) de un instante: el «hoy» de ADR-020. Recortar el instante en UTC
 * adelanta el día cinco horas, de 19:00 a 24:00 de Colombia.
 */
function dayKey(at: Date): string {
  return dateKeyIn(APP_TIME_ZONE, at);
}

/** Condición de la persona en un comité (ADR-027): nuevo, en prueba, transferencia o activo. */
export function conditionFor(person: {
  isNew: boolean;
  probation: boolean;
  transferredIn: boolean;
}): Condition {
  if (person.isNew) {
    return "NEW";
  }
  if (person.probation) {
    return "PROBATION";
  }
  if (person.transferredIn) {
    return "TRANSFER";
  }
  return "ACTIVE";
}

/** Lo que el roster del término dice de la persona; viene igual en la fila de cada comité suyo. */
interface RosterStandingRow {
  status: MembershipStatus;
  /** Nuevo en el término: ya viene decidido en el roster de `people` (ADR-121 regla 4). */
  isNew: boolean;
  /** Prueba en todos los comités; la de un solo comité va en su `CommitteeFact`. */
  probation: boolean;
}

/**
 * Estado, condición de nuevo y prueba de la persona en el término, a partir de sus filas del roster.
 * Quién es nuevo no se decide acá: lo dice `people`, con la misma función que usa la guarda de
 * cargos, y llega en cada fila. Los tres datos son de la persona y no del comité, así que alcanza con
 * la primera fila; sin filas no hay membresía que contar.
 */
export function personStanding(
  rows: readonly RosterStandingRow[],
): Pick<PersonFacts, "status" | "isNew" | "probation"> {
  const first = rows[0];
  if (!first) {
    return { status: "INACTIVE", isNew: false, probation: false };
  }
  return { status: first.status, isNew: first.isNew, probation: first.probation };
}

/** Banda de riesgo de los estados abiertos (ADR-036 regla 4): aviso, no consecuencia. */
const RISK_BAND = 10;

/** Puntos por debajo del umbral que dejan en prueba según la condición (ADR-060 regla 1). */
export function marginFor(
  condition: Condition,
  margins: PermanenceConfig["probationMargins"],
): number {
  switch (condition) {
    case "NEW":
      return margins.new;
    case "PROBATION":
      return margins.probation;
    case "TRANSFER":
      return margins.transfer;
    default:
      return margins.active;
  }
}

/** Umbral del comité: el máximo de los que aplican (prueba con transferencia usa el de prueba). */
export function thresholdFor(
  person: { isNew: boolean; probation: boolean; transferredIn: boolean },
  thresholds: PermanenceConfig["thresholds"],
): number {
  const candidates = [thresholds.active];
  if (person.isNew) {
    candidates.push(thresholds.new);
  }
  if (person.probation) {
    candidates.push(thresholds.probation);
  }
  if (person.transferredIn) {
    candidates.push(thresholds.transfer);
  }
  return Math.max(...candidates);
}

export function ruleApplies(appliesTo: AppliesTo, isNew: boolean): boolean {
  return appliesTo === "ALL" || (appliesTo === "NEW") === isNew;
}

/** Valor del tramo alcanzado con `count` grupos buenos (tramos ordenados por cantidad). */
export function tierFor(
  tiers: ReadonlyArray<{ count: number; value: number }>,
  count: number,
): number {
  let value = 0;
  for (const tier of [...tiers].sort((a, b) => a.count - b.count)) {
    if (count >= tier.count) {
      value = tier.value;
    }
  }
  return value;
}

export function evaluationWindow(
  term: Pick<TermLike, "endsOn" | "permanenceClosedAt">,
  config: Pick<PermanenceConfig, "evaluationWindowDays">,
  now: Date,
): { opensOn: string; open: boolean } {
  const opensOn = addDays(term.endsOn, -config.evaluationWindowDays);
  return { opensOn, open: term.permanenceClosedAt === null && dayKey(now) >= opensOn };
}

function occasionMatches(
  occasion: OccasionFact,
  filter: OccasionFilter,
  ruleCommitteeId: string | null,
): boolean {
  if (occasion.status === "CANCELLED") {
    return false;
  }
  if (filter.occasionIds && filter.occasionIds.length > 0) {
    return filter.occasionIds.includes(occasion.id);
  }
  if (filter.category && occasion.category !== filter.category) {
    return false;
  }
  if (filter.kind && occasion.kind !== filter.kind) {
    return false;
  }
  if (filter.committee === "OWN" && occasion.committeeId !== ruleCommitteeId) {
    return false;
  }
  if (filter.newMembersOnly === "ONLY" && !occasion.newMembersOnly) {
    return false;
  }
  if (filter.newMembersOnly === "EXCLUDE" && occasion.newMembersOnly) {
    return false;
  }
  return true;
}

function upcomingOf(occasions: OccasionFact[], now: Date): OccasionFact[] {
  return occasions
    .filter((item) => item.startsAt > now && item.status !== "CLOSED")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

function toUpcoming(occasions: OccasionFact[]): UpcomingOccasion[] {
  return occasions.slice(0, 3).map((item) => ({
    occasionId: item.id,
    title: item.title,
    location: item.location,
    startsAt: item.startsAt.toISOString(),
  }));
}

interface CheckInCounts {
  attended: number;
  occurred: number;
  upcoming: OccasionFact[];
  /** null cuando no hay información (nada ocurrió, nada programado, sin esperadas). */
  opportunities: number | null;
}

function countCheckIns(
  facts: TermFacts,
  person: PersonFacts,
  filter: OccasionFilter,
  ruleCommitteeId: string | null,
  now: Date,
): CheckInCounts {
  const matching = facts.occasions.filter((item) => occasionMatches(item, filter, ruleCommitteeId));
  const attended = matching.filter((item) => person.attended.has(item.id)).length;
  const occurred = matching.filter((item) => item.startsAt <= now).length;
  const upcoming = upcomingOf(matching, now);
  const expected = filter.expectedCount;
  let opportunities: number | null;
  if (expected === undefined) {
    opportunities = occurred === 0 && upcoming.length === 0 ? null : upcoming.length;
  } else {
    opportunities = Math.max(upcoming.length, expected - occurred);
  }
  return { attended, occurred, upcoming, opportunities };
}

function groupsOf(
  facts: TermFacts,
  groupKind: WorkGroupKind,
  code: string | undefined,
  alsoCounts: readonly WorkGroupKind[],
): GroupFact[] {
  // Un criterio fijado a un grupo concreto se evalúa contra ese grupo: el código ignora la
  // equivalencia de ADR-071.
  const kinds: readonly WorkGroupKind[] = code ? [groupKind] : [groupKind, ...alsoCounts];
  return facts.groups.filter((item) => kinds.includes(item.kind) && (!code || item.code === code));
}

interface GroupStanding {
  groups: Array<{
    groupId: string;
    name: string;
    /** Con qué tipo entra un grupo que cumple el criterio por equivalencia (ADR-071); nulo si es el propio. */
    equivalentKind: WorkGroupKind | null;
    evaluation: Evaluation;
    evaluatorIds: string[];
  }>;
  goodCount: number;
  pendingCount: number;
}

function groupStanding(
  facts: TermFacts,
  person: PersonFacts,
  groupKind: WorkGroupKind,
  code?: string,
  alsoCounts: readonly WorkGroupKind[] = [],
) {
  const candidates = groupsOf(facts, groupKind, code, alsoCounts);
  const byId = new Map(candidates.map((item) => [item.id, item]));
  const groups: GroupStanding["groups"] = [];
  for (const membership of person.groupMemberships) {
    const group = byId.get(membership.groupId);
    if (!group) {
      continue;
    }
    if (membership.leftAt && membership.evaluation === "PENDING") {
      continue;
    }
    groups.push({
      groupId: group.id,
      name: group.name,
      equivalentKind: group.kind === groupKind ? null : group.kind,
      evaluation: membership.evaluation,
      evaluatorIds: group.evaluatorIds,
    });
  }
  // Un macroevento cuenta una vez, ya sea por su GT o por su GAP (ADR-071).
  const identity = (groupId: string) => {
    const group = byId.get(groupId);
    return group && (group.kind === "GT_MACROEVENT" || group.kind === "GAP")
      ? (group.macroeventId ?? groupId)
      : groupId;
  };
  const good = new Set(
    groups.filter((item) => item.evaluation === "GOOD").map((item) => identity(item.groupId)),
  );
  const pending = new Set(
    groups
      .filter((item) => item.evaluation === "PENDING" && !good.has(identity(item.groupId)))
      .map((item) => identity(item.groupId)),
  );
  return { groups, goodCount: good.size, pendingCount: pending.size } satisfies GroupStanding;
}

interface ComputeOptions {
  now: Date;
  /** Con el término cerrado no queda nada posible y los estados son finales. */
  closed: boolean;
  windowOpen: boolean;
}

function groupAchieved(
  params: Extract<Rule, { computation: "GROUP_EVALUATED" }>["params"],
  weight: number,
  goodCount: number,
): { achieved: number; tier: number | null } {
  if (params.mode === "PER_GROUP") {
    return { achieved: Math.min(weight, (params.perGroup ?? 0) * goodCount), tier: null };
  }
  if (params.mode === "TIERS") {
    const tier = tierFor(params.tiers ?? [], goodCount);
    return { achieved: Math.min(weight, tier), tier };
  }
  return { achieved: goodCount >= 1 ? weight : 0, tier: null };
}

function computeCriterion(
  rule: Rule,
  facts: TermFacts,
  person: PersonFacts,
  options: ComputeOptions,
): CriterionResult {
  const { now, closed, windowOpen } = options;
  const weight = rule.weight;
  const base = {
    ruleId: rule.id,
    key: rule.key,
    label: rule.label,
    computation: rule.computation,
    weight,
  };
  const cap = (value: number) => clamp(round2(value), 0, weight);
  const leftover = (achieved: number) => (closed ? 0 : round2(weight - achieved));

  switch (rule.computation) {
    case "CHECKIN_COUNT": {
      const counts = countCheckIns(facts, person, rule.params, rule.committeeId, now);
      const achieved = cap(rule.params.perUnit * counts.attended);
      const remaining = closed
        ? 0
        : counts.opportunities === null
          ? round2(weight - achieved)
          : cap(Math.min(weight - achieved, rule.params.perUnit * counts.opportunities));
      return {
        ...base,
        achieved,
        remaining,
        detail: {
          type: "CHECKIN_COUNT",
          attended: counts.attended,
          perUnit: rule.params.perUnit,
          occurred: counts.occurred,
          upcoming: toUpcoming(counts.upcoming),
          opportunities: counts.opportunities,
        },
      };
    }
    case "CHECKIN_THRESHOLD": {
      const counts = countCheckIns(facts, person, rule.params, rule.committeeId, now);
      const reached = counts.attended >= rule.params.minCount;
      const achieved = reached ? weight : 0;
      const stillPossible =
        counts.opportunities === null ||
        counts.attended + counts.opportunities >= rule.params.minCount;
      const remaining = closed || reached ? 0 : stillPossible ? weight : 0;
      return {
        ...base,
        achieved,
        remaining,
        detail: {
          type: "CHECKIN_THRESHOLD",
          attended: counts.attended,
          minCount: rule.params.minCount,
          occurred: counts.occurred,
          upcoming: toUpcoming(counts.upcoming),
          opportunities: counts.opportunities,
        },
      };
    }
    case "CHECKIN_RATE": {
      const membership = person.committees.find((item) => item.committeeId === rule.committeeId);
      const meetings = facts.occasions.filter(
        (item) =>
          item.status !== "CANCELLED" &&
          item.category === rule.params.category &&
          item.committeeId === rule.committeeId,
      );
      const eligible = meetings.filter((item) => {
        if (!membership) {
          return false;
        }
        if (membership.joinedAt && membership.joinedAt > item.startsAt) {
          return false;
        }
        if (membership.leftAt && membership.leftAt <= item.startsAt) {
          return false;
        }
        return true;
      });
      // Una reunión con excusa aceptada sale del denominador (ADR-060 regla 5).
      const held = eligible.filter((item) => item.startsAt <= now && !person.excused.has(item.id));
      const attended = held.filter((item) => person.attended.has(item.id)).length;
      const future = upcomingOf(eligible, now).length;
      const rate = held.length === 0 ? 0 : attended / held.length;
      const achieved = cap(weight * rate);
      let remaining = 0;
      if (!closed) {
        if (held.length + future === 0) {
          remaining = weight;
        } else {
          const projected = (attended + future) / (held.length + future);
          remaining = cap(weight * projected - achieved);
        }
      }
      return {
        ...base,
        achieved,
        remaining,
        detail: { type: "CHECKIN_RATE", attended, held: held.length, future, rate: round2(rate) },
      };
    }
    case "GROUP_EVALUATED": {
      const standing = groupStanding(
        facts,
        person,
        rule.params.groupKind,
        rule.params.code,
        rule.params.alsoCounts,
      );
      const { achieved: raw, tier } = groupAchieved(rule.params, weight, standing.goodCount);
      const achieved = cap(raw);
      let remaining = 0;
      if (!closed) {
        if (!windowOpen) {
          remaining = round2(weight - achieved);
        } else {
          const potential = groupAchieved(
            rule.params,
            weight,
            standing.goodCount + standing.pendingCount,
          ).achieved;
          remaining = cap(potential - achieved);
        }
      }
      return {
        ...base,
        achieved,
        remaining,
        detail: {
          type: "GROUP_EVALUATED",
          groups: standing.groups,
          goodCount: standing.goodCount,
          pendingCount: standing.pendingCount,
          tier,
        },
      };
    }
    case "COMPOSITE": {
      const counts = countCheckIns(facts, person, rule.params.checkIns, rule.committeeId, now);
      const standing = groupStanding(
        facts,
        person,
        rule.params.group.groupKind,
        rule.params.group.code,
      );
      const group =
        standing.groups.find((item) => item.evaluation === "GOOD") ??
        standing.groups.find((item) => item.evaluation === "PENDING") ??
        standing.groups[0] ??
        null;
      const reached = counts.attended >= rule.params.checkIns.minCount;
      const good = standing.goodCount >= 1;
      const eitherEvidence = rule.params.eitherEvidence === true;
      const fulfilled = eitherEvidence ? reached || good : reached && good;
      const achieved = fulfilled ? weight : 0;
      const checkInsPossible =
        reached ||
        counts.opportunities === null ||
        counts.attended + counts.opportunities >= rule.params.checkIns.minCount;
      const groupPossible = good || !windowOpen || standing.pendingCount > 0;
      const possible = eitherEvidence
        ? checkInsPossible || groupPossible
        : checkInsPossible && groupPossible;
      const remaining = closed || fulfilled || !possible ? 0 : weight;
      return {
        ...base,
        achieved,
        remaining,
        detail: {
          type: "COMPOSITE",
          attended: counts.attended,
          minCount: rule.params.checkIns.minCount,
          ...(eitherEvidence ? { eitherEvidence } : {}),
          upcoming: toUpcoming(counts.upcoming),
          group,
        },
      };
    }
    case "LEADER_SCORE": {
      const score = person.leaderScores.find((item) => item.ruleId === rule.id) ?? null;
      const value = score ? score.value : rule.params.mandatory ? weight : 0;
      const achieved = cap(value);
      return {
        ...base,
        achieved,
        remaining: leftover(achieved),
        detail: {
          type: "LEADER_SCORE",
          value: score ? score.value : null,
          note: score?.note ?? null,
          scoredAt: score ? score.scoredAt.toISOString() : null,
          mandatory: rule.params.mandatory,
        },
      };
    }
    case "MANUAL": {
      const credit = person.credits.find((item) => item.ruleId === rule.id) ?? null;
      const achieved = cap(credit?.value ?? 0);
      return {
        ...base,
        achieved,
        remaining: leftover(achieved),
        detail: { type: "MANUAL", credited: credit?.value ?? null, reason: credit?.reason ?? null },
      };
    }
    default: {
      const never: never = rule;
      throw new Error(`cálculo desconocido: ${JSON.stringify(never)}`);
    }
  }
}

function withBonuses(criterion: CriterionResult, bonuses: PersonFacts["bonuses"]): CriterionResult {
  const grants = bonuses.filter((bonus) => bonus.ruleId === criterion.ruleId);
  if (grants.length === 0) return criterion;

  let achieved = criterion.achieved;
  const detail = grants.map(({ id, reason, value }) => {
    const applied = Math.min(value, round2(criterion.weight - achieved));
    achieved = round2(achieved + applied);
    return { id, reason, value, applied };
  });
  return {
    ...criterion,
    achieved,
    remaining: Math.min(criterion.remaining, round2(criterion.weight - achieved)),
    bonusBreakdown: { baseAchieved: criterion.achieved, grants: detail },
  };
}

/**
 * Estado abierto por la banda de riesgo (ADR-036 regla 4) o, cerrado, el final con el margen de
 * prueba de la condición (ADR-060 regla 1), como si cerrara hoy.
 */
export function stateFor(
  total: number,
  remaining: number,
  threshold: number,
  probationMargin: number,
  closed: boolean,
): PermanenceState {
  if (closed) {
    return finalStateFor(total, threshold, probationMargin);
  }
  const margin = round2(total + remaining - threshold);
  if (total >= threshold || margin >= RISK_BAND) {
    return "EN_CAMINO";
  }
  return margin >= 0 ? "EN_RIESGO" : "NO_ALCANZA";
}

export function finalStateFor(
  total: number,
  threshold: number,
  probationMargin: number,
): FinalState {
  if (total >= threshold) {
    return "CUMPLE";
  }
  return total >= threshold - probationMargin ? "PRUEBA" : "NO_CUMPLE";
}

/** Lo que un snapshot guarda del resultado de una persona: la parte general y la de cada comité. */
export interface SnapshotResults {
  general: CriterionResult[];
  results: CommitteeResult[];
}

/**
 * El resultado tal como queda al cerrar la permanencia (ADR-116 regla 6): el estado de cada comité es
 * el final y ya no queda nada posible. Es lo que da `computePerson` con el término cerrado en el mismo
 * instante, sin volver a leer los hechos: lo logrado, el umbral y el detalle de cada criterio no cambian.
 */
export function closedResults(open: SnapshotResults): SnapshotResults {
  const settle = (criterion: CriterionResult): CriterionResult => ({ ...criterion, remaining: 0 });
  return {
    general: open.general.map(settle),
    results: open.results.map((result) => ({
      ...result,
      remaining: 0,
      margin: round2(result.total - result.threshold),
      state: result.finalState,
      criteria: result.criteria.map(settle),
    })),
  };
}

function sum(values: number[]): number {
  return round2(values.reduce((acc, value) => acc + value, 0));
}

function mandatoryFor(facts: TermFacts, person: PersonFacts, now: Date): MandatoryView {
  const assemblies = facts.occasions.filter(
    (item) => item.kind === "ASSEMBLY" && item.assemblyKind !== null && item.status !== "CANCELLED",
  );
  const attendedOf = (kind: AssemblyKindName) =>
    assemblies.filter((item) => item.assemblyKind === kind && person.attended.has(item.id)).length;
  const excusedOf = (kind: AssemblyKindName) =>
    assemblies.filter((item) => item.assemblyKind === kind && person.excused.has(item.id)).length;
  const upcomingOf = (kind: AssemblyKindName) =>
    assemblies.filter((item) => item.assemblyKind === kind && item.startsAt > now).length;
  // Una obligatoria con excusa aceptada no se celebró "sin registro": no se pierde (ADR-060 regla 5).
  const heldOf = (kind: AssemblyKindName) =>
    assemblies.filter(
      (item) => item.assemblyKind === kind && item.startsAt <= now && !person.excused.has(item.id),
    ).length;
  const excused = (["ORDINARY", "BOARD_ELECTION", "RUNOFF"] as const).filter((kind) =>
    assemblies.some((item) => item.assemblyKind === kind && person.excused.has(item.id)),
  );
  const runoffs = assemblies.filter((item) => item.assemblyKind === "RUNOFF");
  const requiredRunoffs = person.assemblyRequirement.requiresRunoff
    ? Math.max(1, runoffs.length, person.assemblyRequirement.requiredRunoffs ?? 0)
    : 0;
  const attendedRunoffs = attendedOf("RUNOFF");
  const required = {
    ordinary: person.assemblyRequirement.requiredOrdinary,
    boardElection: person.assemblyRequirement.requiresBoardElection,
    runoff: person.assemblyRequirement.requiresRunoff,
    runoffCount: requiredRunoffs,
  };
  const attended = {
    ordinary: attendedOf("ORDINARY"),
    boardElection: attendedOf("BOARD_ELECTION") > 0,
    runoff: requiredRunoffs > 0 ? attendedRunoffs >= requiredRunoffs : attendedRunoffs > 0,
    runoffCount: attendedRunoffs,
  };
  const missing: AssemblyKindName[] = [];
  const lost: AssemblyKindName[] = [];
  // Perdida: ya se celebró alguna de ese tipo sin registro y no queda otra programada que la reemplace.
  const isLost = (kind: AssemblyKindName, attendedCount: number, requiredCount: number) =>
    heldOf(kind) > attendedCount && attendedCount + upcomingOf(kind) < requiredCount;
  if (attended.ordinary + excusedOf("ORDINARY") < required.ordinary) {
    missing.push("ORDINARY");
    if (isLost("ORDINARY", attended.ordinary, required.ordinary - excusedOf("ORDINARY"))) {
      lost.push("ORDINARY");
    }
  }
  if (required.boardElection && !attended.boardElection && excusedOf("BOARD_ELECTION") === 0) {
    missing.push("BOARD_ELECTION");
    if (isLost("BOARD_ELECTION", 0, 1)) {
      lost.push("BOARD_ELECTION");
    }
  }
  const satisfiedRunoffs = runoffs.filter(
    (item) => person.attended.has(item.id) || person.excused.has(item.id),
  ).length;
  if (required.runoff && satisfiedRunoffs < requiredRunoffs) {
    missing.push("RUNOFF");
    // Las vueltas son ocasiones independientes: otra futura o firmada no reemplaza esta falta.
    if (
      runoffs.some(
        (item) =>
          item.startsAt <= now && !person.attended.has(item.id) && !person.excused.has(item.id),
      )
    ) {
      lost.push("RUNOFF");
    }
  }
  const upcoming = assemblies
    .filter((item) => item.startsAt > now && !person.attended.has(item.id))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .slice(0, 3)
    .map((item) => ({
      occasionId: item.id,
      title: item.title,
      location: item.location,
      startsAt: item.startsAt.toISOString(),
      assemblyKind: item.assemblyKind as AssemblyKindName,
    }));
  const inductions = facts.occasions.filter(
    (item) => item.category === "INDUCTION" && item.status !== "CANCELLED",
  );
  const inductionAttended = inductions.some((item) => person.attended.has(item.id));
  const inductionExcused = inductions.some((item) => person.excused.has(item.id));
  const induction = {
    required: person.isNew,
    attended: inductionAttended,
    excused: inductionExcused,
    pending:
      person.isNew &&
      !inductionAttended &&
      !inductionExcused &&
      (inductions.length === 0 || inductions.some((item) => item.startsAt > now)),
  };
  return {
    required,
    attended,
    met: missing.length === 0 && (!induction.required || inductionAttended || inductionExcused),
    missing,
    lost,
    excused,
    upcoming,
    induction,
  };
}

/** El resultado completo de una persona en el término: general, por comité y obligatorias. */
export function computePerson(facts: TermFacts, person: PersonFacts, now: Date): PersonPermanence {
  const closed = facts.term.permanenceClosedAt !== null;
  const windowOpen = evaluationWindow(facts.term, facts.config, now).open;
  const options: ComputeOptions = { now, closed, windowOpen };
  const liveCommittees = person.committees.filter((item) => item.leftAt === null);
  const evaluated = person.status === "ACTIVE" && liveCommittees.length > 0;
  const score = (rule: Rule) =>
    withBonuses(computeCriterion(rule, facts, person, options), person.bonuses);
  const applicable = facts.rules.filter((rule) => ruleApplies(rule.appliesTo, person.isNew));
  const generalRules = applicable
    .filter((rule) => rule.scope === "GENERAL")
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const general = evaluated ? generalRules.map(score) : [];
  const generalTotal = sum(general.map((item) => item.achieved));
  // Sin tabla cargada, todo el nominal sigue siendo posible: nadie arranca en "no alcanza".
  const generalRemaining =
    generalRules.length === 0
      ? closed
        ? 0
        : facts.term.generalNominal
      : sum(general.map((item) => item.remaining));
  const generalMax =
    generalRules.length === 0
      ? facts.term.generalNominal
      : sum(generalRules.map((rule) => rule.weight));
  const results: CommitteeResult[] = evaluated
    ? liveCommittees.map((membership) => {
        const rules = applicable
          .filter(
            (rule) => rule.scope === "COMMITTEE" && rule.committeeId === membership.committeeId,
          )
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const criteria = rules.map(score);
        const committeeTotal = sum(criteria.map((item) => item.achieved));
        const committeeRemaining =
          rules.length === 0
            ? closed
              ? 0
              : facts.term.committeeNominal
            : sum(criteria.map((item) => item.remaining));
        const total = round2(generalTotal + committeeTotal);
        const remaining = round2(generalRemaining + committeeRemaining);
        const shape = {
          isNew: person.isNew && !membership.reportAsVeteran,
          probation: person.probation || membership.probation,
          transferredIn: membership.transferredIn,
        };
        const condition = conditionFor(shape);
        const threshold = thresholdFor(shape, facts.config.thresholds);
        const margin = marginFor(condition, facts.config.probationMargins);
        return {
          committeeId: membership.committeeId,
          transferredIn: membership.transferredIn,
          condition,
          threshold,
          committeeTotal,
          committeeMax:
            rules.length === 0
              ? facts.term.committeeNominal
              : sum(rules.map((rule) => rule.weight)),
          total,
          remaining,
          margin: round2(total + remaining - threshold),
          state: stateFor(total, remaining, threshold, margin, closed),
          finalState: finalStateFor(total, threshold, margin),
          criteria,
        };
      })
    : [];
  return {
    personId: person.personId,
    status: person.status,
    isNew: person.isNew,
    probation: person.probation || liveCommittees.some((item) => item.probation),
    expulsionWarning: person.expulsionWarning,
    evaluated,
    general,
    generalTotal,
    generalMax,
    results,
    mandatory: mandatoryFor(facts, person, now),
  };
}

export type CommitteeDecision = Exclude<DecisionKind, "EXIT_OE">;

/**
 * Los motivos automáticos de una propuesta del cierre, cada uno con su número: la posición de su texto
 * en T-801 y lo que guarda `permanence_decision.proposal_reason`, con su `check` de 0 a 5. Los números no
 * se mueven: cambiar uno cambia qué texto muestra una decisión ya guardada (ADR-129 regla 3). Continuar,
 * la prueba y la salida de un comité llevan el nombre de su decisión, y por eso se leen con ella.
 */
export const PROPOSAL_REASON = {
  CONTINUES: 0,
  PROBATION: 1,
  EXIT_COMMITTEE: 2,
  /** Sale de la OE porque no le queda un comité donde cumpla o esté en prueba. */
  NO_COMMITTEE: 3,
  /** Sale de la OE porque perdió una asamblea obligatoria. */
  MANDATORY_LOST: 4,
  /** Sale de la OE por una falta grave vigente más otra sanción. */
  SANCTIONS: 5,
} as const satisfies Record<
  CommitteeDecision | "NO_COMMITTEE" | "MANDATORY_LOST" | "SANCTIONS",
  number
>;

/** Motivo automático de una propuesta, en el orden de T-801. */
export type ProposalReason = (typeof PROPOSAL_REASON)[keyof typeof PROPOSAL_REASON];

export interface Proposal {
  committees: Array<{ committeeId: string; proposed: CommitteeDecision; reason: ProposalReason }>;
  person: { proposed: "CONTINUES" | "EXIT_OE"; reason: ProposalReason };
}

/**
 * La causa que obliga a salir de la OE, de la que más pesa a la que menos; nulo si ninguna obliga. Faltar
 * es no tener registro en una obligatoria que sí se celebró y no tiene reemplazo programado; una
 * obligatoria que nunca se registró en el sistema no expulsa a nadie. Una falta grave viva más cualquier
 * otra sanción viva expulsa (Regl. art. 70.3; ADR-060 regla 6). Es la única regla de «por qué sale»
 * (ADR-129 regla 1): de ella saca el cierre el motivo de su propuesta y la baja su causal.
 */
function forcedExitReason(
  result: Pick<PersonPermanence, "mandatory" | "expulsionWarning">,
): typeof PROPOSAL_REASON.MANDATORY_LOST | typeof PROPOSAL_REASON.SANCTIONS | null {
  if (result.mandatory.lost.length > 0) {
    return PROPOSAL_REASON.MANDATORY_LOST;
  }
  return result.expulsionWarning ? PROPOSAL_REASON.SANCTIONS : null;
}

/**
 * La causal con que queda guardada la baja de quien el cierre saca de la OE (ADR-060 regla 3, como la
 * enmienda ADR-129 regla 1): una expulsión si algo lo obliga a salir, y si no, la salida por
 * permanencia de quien se queda sin comité o de quien GH decide sacar. Lee lo mismo de un resultado
 * que de su snapshot.
 */
export function exitEndReason(
  result: Pick<PersonPermanence, "mandatory" | "expulsionWarning">,
): "EXPULSION" | "PERMANENCE" {
  return forcedExitReason(result) === null ? "PERMANENCE" : "EXPULSION";
}

/** Propuesta del cierre (ADR-028): por comité según el estado final; por persona si no queda comité, faltó a una obligatoria o la expulsan sus sanciones. */
export function proposeDecisions(result: PersonPermanence): Proposal {
  const committees = result.results.map((item) => {
    let proposed: CommitteeDecision = "EXIT_COMMITTEE";
    if (item.finalState === "CUMPLE") {
      proposed = "CONTINUES";
    } else if (item.finalState === "PRUEBA") {
      proposed = "PROBATION";
    }
    return { committeeId: item.committeeId, proposed, reason: PROPOSAL_REASON[proposed] };
  });
  const forced = forcedExitReason(result);
  const stays = committees.some((item) => item.proposed !== "EXIT_COMMITTEE");
  // Sin nada que obligue, sale quien se queda sin un comité donde cumpla o esté en prueba.
  return {
    committees,
    person:
      forced === null && stays
        ? { proposed: "CONTINUES", reason: PROPOSAL_REASON.CONTINUES }
        : { proposed: "EXIT_OE", reason: forced ?? PROPOSAL_REASON.NO_COMMITTEE },
  };
}

/**
 * Respaldo para las decisiones confirmadas antes de que el motivo de la propuesta se guardara con ellas
 * (migración 0051; DT-392 y DT-401): de esas solo queda qué se propuso. Continuar, la prueba y la salida
 * de un comité llevan su motivo en la propuesta. La salida de la OE no, y se saca de `result`, el
 * resultado que la pantalla muestra: si ese resultado la sigue proponiendo, es su causa de hoy. Si ya no
 * la propone, no queda de dónde sacar por qué se propuso, y se muestra lo que mostraba la pestaña de la
 * Persona 360 antes de ADR-128, que elegía con `mandatory.met`: una fila vieja no pasa a decir nada que
 * no dijera. No es una regla del cierre y no decide nada: una decisión nueva nunca pasa por acá.
 */
function unsavedProposalReason(result: PersonPermanence, proposed: DecisionKind): ProposalReason {
  if (proposed !== "EXIT_OE") {
    return PROPOSAL_REASON[proposed];
  }
  const today = proposeDecisions(result).person;
  if (today.proposed === "EXIT_OE") {
    return today.reason;
  }
  return result.mandatory.met ? PROPOSAL_REASON.NO_COMMITTEE : PROPOSAL_REASON.MANDATORY_LOST;
}

/**
 * El motivo automático que se muestra junto a una decisión ya confirmada (ADR-128 regla 1). `saved` es
 * el motivo con que el cierre la propuso, que `confirmDecisions` guarda con la decisión: si está, es
 * ese, cambien como cambien los hechos después de confirmar. Solo le falta a una decisión confirmada
 * antes de que se guardara, y esa lo saca de `result` con su respaldo.
 */
export function proposalReason(
  saved: ProposalReason | null,
  result: PersonPermanence,
  proposed: DecisionKind,
): ProposalReason {
  return saved ?? unsavedProposalReason(result, proposed);
}

/** Sumas de una tabla frente al nominal: veteranos (todos + veteranos) y nuevos (todos + nuevos). */
export function tableSums(rules: ReadonlyArray<Pick<Rule, "weight" | "appliesTo">>): {
  veterans: number;
  newcomers: number;
} {
  return {
    veterans: sum(rules.filter((r) => r.appliesTo !== "NEW").map((r) => r.weight)),
    newcomers: sum(rules.filter((r) => r.appliesTo !== "VETERAN").map((r) => r.weight)),
  };
}

/** Puntos de diferencia con el nominal a partir de los cuales el editor avisa (ADR-036 regla 3). */
const NOMINAL_TOLERANCE = 5;

export function deviatesFromNominal(sumValue: number, nominal: number): boolean {
  return Math.abs(sumValue - nominal) >= NOMINAL_TOLERANCE;
}

export interface Distribution {
  people: number;
  enCamino: number;
  enRiesgo: number;
  noAlcanza: number;
  average: number;
}

/** Distribución de estados sobre los resultados por comité (vista previa del editor y junta). */
export function distribution(
  rows: ReadonlyArray<Pick<CommitteeResult, "state" | "total">>,
): Distribution {
  const people = rows.length;
  const totals = rows.map((row) => row.total);
  return {
    people,
    enCamino: rows.filter((row) => row.state === "EN_CAMINO" || row.state === "CUMPLE").length,
    enRiesgo: rows.filter((row) => row.state === "EN_RIESGO" || row.state === "PRUEBA").length,
    noAlcanza: rows.filter((row) => row.state === "NO_ALCANZA" || row.state === "NO_CUMPLE").length,
    average: people === 0 ? 0 : round2(totals.reduce((a, b) => a + b, 0) / people),
  };
}

type NoticeKind =
  | "MID_TERM"
  | "CLOSING_WARNING"
  | "NO_ALCANZA"
  | "MANDATORY_ASSEMBLY"
  | "EVALUATIONS_PENDING"
  | "EVALUATION_WINDOW_OPENED"
  | "EVALUATION_WINDOW_CLOSED"
  | "TERM_CLOSED";

/** Días desde la apertura de la ventana en los que el aviso es "se abrió" (T-168) y no "pendientes" (T-188). */
const WINDOW_OPENED_DAYS = 3;
/** Días tras aplicar el cierre en los que Mi OE recuerda entrar a ver el resultado (T-187). */
const CLOSED_NOTICE_DAYS = 30;

export interface Notice {
  kind: NoticeKind;
  committeeId?: string;
  occasionId?: string;
  values: Record<string, string | number>;
}

interface NoticeContext {
  /** Cuántas evaluaciones tiene pendientes la persona como evaluadora (0 si no evalúa nada). */
  pendingEvaluations: number;
  isEvaluator: boolean;
}

/** Avisos que Mi OE muestra (ADR-036 regla 11); la fase 6 los manda por push y correo. */
export function noticesFor(
  term: TermLike,
  result: PersonPermanence,
  config: PermanenceConfig,
  now: Date,
  context: NoticeContext = { pendingEvaluations: 0, isEvaluator: false },
): Notice[] {
  const notices: Notice[] = [];
  const today = dayKey(now);
  const closed = term.permanenceClosedAt !== null;
  if (term.permanenceClosedAt) {
    const daysSince = (now.getTime() - term.permanenceClosedAt.getTime()) / 86_400_000;
    if (result.evaluated && daysSince >= 0 && daysSince <= CLOSED_NOTICE_DAYS) {
      notices.push({ kind: "TERM_CLOSED", values: { término: term.code } });
    }
  }
  if (!closed) {
    const midpoint = midpointDay(term.startsOn, term.endsOn);
    const daysLeft = daysBetween(today, term.endsOn);
    for (const item of result.results) {
      const values = {
        n: Math.round(item.total),
        umbral: item.threshold,
        m: Math.round(item.remaining),
        comité: item.committeeId,
      };
      if (item.state === "NO_ALCANZA") {
        notices.push({ kind: "NO_ALCANZA", committeeId: item.committeeId, values });
      } else if (daysLeft <= config.warningDays && item.total < item.threshold) {
        notices.push({ kind: "CLOSING_WARNING", committeeId: item.committeeId, values });
      } else if (today >= midpoint) {
        notices.push({ kind: "MID_TERM", committeeId: item.committeeId, values });
      }
    }
    for (const assembly of result.mandatory.upcoming) {
      const startsAt = new Date(assembly.startsAt).getTime();
      if (startsAt - now.getTime() <= 86_400_000) {
        notices.push({
          kind: "MANDATORY_ASSEMBLY",
          occasionId: assembly.occasionId,
          values: { asamblea: assembly.title, fecha: assembly.startsAt, lugar: assembly.location },
        });
      }
    }
  }
  if (context.isEvaluator) {
    const window = evaluationWindow(term, config, now);
    if (window.open && context.pendingEvaluations > 0) {
      notices.push({
        kind:
          today <= addDays(window.opensOn, WINDOW_OPENED_DAYS)
            ? "EVALUATION_WINDOW_OPENED"
            : "EVALUATIONS_PENDING",
        values: { n: context.pendingEvaluations, fecha: term.endsOn, término: term.code },
      });
    } else if (!window.open && !closed) {
      notices.push({ kind: "EVALUATION_WINDOW_CLOSED", values: { fecha: window.opensOn } });
    }
  }
  return notices;
}
