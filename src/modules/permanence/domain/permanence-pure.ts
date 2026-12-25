import {
  APP_TIME_ZONE,
  addDays,
  dateKeyIn,
  daysBetween,
  midpointDay,
} from "@/shared/lib/dates-pure";
import { criterionResult, round2, sum } from "./criteria-pure";
import { mandatoryFor } from "./mandatory-pure";
import type { AppliesTo, Rule } from "./params";
import type {
  CommitteeDecision,
  CommitteeFact,
  CommitteeResult,
  Condition,
  CriterionResult,
  DecisionKind,
  FinalState,
  MandatoryView,
  PermanenceConfig,
  PermanenceState,
  PersonDecision,
  PersonFacts,
  PersonPermanence,
  SnapshotResults,
  TermFacts,
  TermLike,
} from "./permanence-types";

export { round2, tierFor } from "./criteria-pure";
export type {
  CommitteeFact,
  GroupFact,
  OccasionFact,
  PermanenceConfig,
  PersonFacts,
  TermFacts,
} from "./permanence-types";

// Cálculo de permanencia sin I/O (ADR-025, ADR-028, ADR-036): recibe reglas y hechos y devuelve,
// por persona, el desglose general, un resultado por comité y las asambleas obligatorias. Todo lo
// que se muestra o se decide sale de aquí; el snapshot solo persiste el resultado.

interface ScoredTables {
  general: readonly CriterionResult[];
  results: readonly Pick<CommitteeResult, "criteria">[];
}

/** Todos los criterios de un resultado: los generales y los de cada comité. */
export function allCriteria(result: ScoredTables): CriterionResult[] {
  return [...result.general, ...result.results.flatMap((item) => item.criteria)];
}

/** Quiénes evaluaron los grupos que aparecen en un resultado, sin repetir. */
export function resultEvaluatorIds(result: ScoredTables): string[] {
  const ids = allCriteria(result).flatMap(({ detail }) => {
    if (detail.type === "GROUP_EVALUATED") return detail.groups.flatMap((g) => g.evaluatorIds);
    return detail.type === "COMPOSITE" ? (detail.group?.evaluatorIds ?? []) : [];
  });
  return [...new Set(ids)];
}

/** El «hoy» de ADR-020: recortar el instante en UTC adelanta el día de 19:00 a 24:00 de Colombia. */
function dayKey(at: Date): string {
  return dateKeyIn(APP_TIME_ZONE, at);
}

/** Condición de la persona en un comité: nuevo, en prueba, transferencia o activo. */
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
type RosterStandingRow = Pick<PersonFacts, "status" | "isNew" | "probation">;

/**
 * Estado, condición de nuevo (la decide `people`, ADR-121) y prueba de la persona en el término. Los
 * tres son de la persona y no del comité: alcanza con la primera fila.
 */
export function personStanding(rows: readonly RosterStandingRow[]): RosterStandingRow {
  const first = rows[0];
  if (!first) {
    return { status: "INACTIVE", isNew: false, probation: false };
  }
  return { status: first.status, isNew: first.isNew, probation: first.probation };
}

/** Banda de riesgo de los estados abiertos: aviso, no consecuencia. */
const RISK_BAND = 10;

/** Puntos por debajo del umbral que dejan en prueba según la condición. */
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

export function evaluationWindow(
  term: Pick<TermLike, "endsOn" | "permanenceClosedAt">,
  config: Pick<PermanenceConfig, "evaluationWindowDays">,
  now: Date,
): { opensOn: string; open: boolean } {
  const opensOn = addDays(term.endsOn, -config.evaluationWindowDays);
  return { opensOn, open: term.permanenceClosedAt === null && dayKey(now) >= opensOn };
}

/**
 * Estado abierto por la banda de riesgo o, cerrado, el final con el margen de prueba de la
 * condición, como si cerrara hoy.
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

/**
 * El resultado tal como queda al cerrar la permanencia (ADR-116): lo mismo que da `computePerson` con
 * el término cerrado en ese instante, sin volver a leer los hechos.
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

/**
 * Los totales de una tabla de criterios. Sin reglas cargadas, todo el nominal sigue siendo posible:
 * nadie arranca en «no alcanza».
 */
function tableTotals(rules: Rule[], criteria: CriterionResult[], nominal: number, closed: boolean) {
  const total = sum(criteria.map((item) => item.achieved));
  if (rules.length === 0) {
    return { total, remaining: closed ? 0 : nominal, max: nominal };
  }
  return {
    total,
    remaining: sum(criteria.map((item) => item.remaining)),
    max: sum(rules.map((rule) => rule.weight)),
  };
}

/** El resultado completo de una persona en el término: general, por comité y obligatorias. */
export function computePerson(facts: TermFacts, person: PersonFacts, now: Date): PersonPermanence {
  const { term, config } = facts;
  const closed = term.permanenceClosedAt !== null;
  const scoring = {
    facts,
    person,
    now,
    closed,
    windowOpen: evaluationWindow(term, config, now).open,
  };
  const liveCommittees = person.committees.filter((item) => item.leftAt === null);
  const evaluated = person.status === "ACTIVE" && liveCommittees.length > 0;
  const applicable = facts.rules
    .filter((rule) => ruleApplies(rule.appliesTo, person.isNew))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const generalRules = applicable.filter((rule) => rule.scope === "GENERAL");
  const general = evaluated ? generalRules.map((rule) => criterionResult(rule, scoring)) : [];
  const generalTotals = tableTotals(generalRules, general, term.generalNominal, closed);

  const committeeResult = (membership: CommitteeFact): CommitteeResult => {
    const rules = applicable.filter(
      (rule) => rule.scope === "COMMITTEE" && rule.committeeId === membership.committeeId,
    );
    const criteria = rules.map((rule) => criterionResult(rule, scoring));
    const committeeTotals = tableTotals(rules, criteria, term.committeeNominal, closed);
    const total = round2(generalTotals.total + committeeTotals.total);
    const remaining = round2(generalTotals.remaining + committeeTotals.remaining);
    const standing = {
      isNew: person.isNew && !membership.reportAsVeteran,
      probation: person.probation || membership.probation,
      transferredIn: membership.transferredIn,
    };
    const condition = conditionFor(standing);
    const threshold = thresholdFor(standing, config.thresholds);
    const probationMargin = marginFor(condition, config.probationMargins);
    return {
      committeeId: membership.committeeId,
      transferredIn: membership.transferredIn,
      condition,
      threshold,
      committeeTotal: committeeTotals.total,
      committeeMax: committeeTotals.max,
      total,
      remaining,
      margin: round2(total + remaining - threshold),
      state: stateFor(total, remaining, threshold, probationMargin, closed),
      finalState: finalStateFor(total, threshold, probationMargin),
      criteria,
    };
  };

  return {
    personId: person.personId,
    status: person.status,
    isNew: person.isNew,
    probation: person.probation || liveCommittees.some((item) => item.probation),
    expulsionWarning: person.expulsionWarning,
    evaluated,
    general,
    generalTotal: generalTotals.total,
    generalMax: generalTotals.max,
    results: evaluated ? liveCommittees.map(committeeResult) : [],
    mandatory: mandatoryFor(facts, person, now),
  };
}

/**
 * Los motivos automáticos de una propuesta del cierre. Cada número es la posición de su texto en T-801
 * y lo que guarda `permanence_decision.proposal_reason`: moverlo cambia qué muestra una decisión ya
 * guardada (ADR-129).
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

const DECISION_BY_FINAL_STATE = {
  CUMPLE: "CONTINUES",
  PRUEBA: "PROBATION",
  NO_CUMPLE: "EXIT_COMMITTEE",
} as const satisfies Record<FinalState, CommitteeDecision>;

export interface CommitteeProposal {
  committeeId: string;
  proposed: CommitteeDecision;
  reason: ProposalReason;
}

/** Lo que el cierre propone para un comité según su estado final. */
export function proposeForCommittee({
  committeeId,
  finalState,
}: CommitteeResult): CommitteeProposal {
  const proposed = DECISION_BY_FINAL_STATE[finalState];
  return { committeeId, proposed, reason: PROPOSAL_REASON[proposed] };
}

interface Proposal {
  committees: CommitteeProposal[];
  person: { proposed: PersonDecision; reason: ProposalReason };
}

/**
 * La causa que obliga a salir de la OE, de la que más pesa a la que menos; nulo si ninguna obliga
 * (Regl. art. 70.3; ADR-060). De ella salen el motivo de la propuesta y la causal de la baja.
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
 * La causal con que se guarda la baja de quien el cierre saca de la OE (ADR-129): expulsión si algo lo
 * obliga a salir; si no, permanencia.
 */
export function exitEndReason(
  result: Pick<PersonPermanence, "mandatory" | "expulsionWarning">,
): "EXPULSION" | "PERMANENCE" {
  return forcedExitReason(result) === null ? "PERMANENCE" : "EXPULSION";
}

/** Propuesta del cierre: por comité según el estado final; por persona si no queda comité, faltó a una obligatoria o la expulsan sus sanciones. */
export function proposeDecisions(result: PersonPermanence): Proposal {
  const committees = result.results.map(proposeForCommittee);
  const forced = forcedExitReason(result);
  const stays = committees.some((item) => item.proposed !== "EXIT_COMMITTEE");
  return {
    committees,
    person:
      forced === null && stays
        ? { proposed: "CONTINUES", reason: PROPOSAL_REASON.CONTINUES }
        : { proposed: "EXIT_OE", reason: forced ?? PROPOSAL_REASON.NO_COMMITTEE },
  };
}

/**
 * El motivo automático que se muestra junto a una decisión ya confirmada (ADR-128): el guardado con
 * ella. Las confirmadas antes de la migración 0051 no lo tienen y se deduce de `result`; si ese
 * resultado ya no propone la salida de la OE, se elige con `mandatory.met`, como se mostraba entonces.
 */
export function proposalReason(
  saved: ProposalReason | null,
  result: PersonPermanence,
  proposed: DecisionKind,
): ProposalReason {
  if (saved !== null) {
    return saved;
  }
  if (proposed !== "EXIT_OE") {
    return PROPOSAL_REASON[proposed];
  }
  const current = proposeDecisions(result).person;
  if (current.proposed === "EXIT_OE") {
    return current.reason;
  }
  return result.mandatory.met ? PROPOSAL_REASON.NO_COMMITTEE : PROPOSAL_REASON.MANDATORY_LOST;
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

/** Puntos de diferencia con el nominal a partir de los cuales el editor avisa. */
const NOMINAL_TOLERANCE = 5;

export function deviatesFromNominal(total: number, nominal: number): boolean {
  return Math.abs(total - nominal) >= NOMINAL_TOLERANCE;
}

export interface Distribution {
  people: number;
  onTrack: number;
  atRisk: number;
  outOfReach: number;
  average: number;
}

/** Distribución de estados sobre los resultados por comité (vista previa del editor y junta). */
export function distribution(
  rows: ReadonlyArray<Pick<CommitteeResult, "state" | "total">>,
): Distribution {
  const people = rows.length;
  return {
    people,
    onTrack: rows.filter((row) => row.state === "EN_CAMINO" || row.state === "CUMPLE").length,
    atRisk: rows.filter((row) => row.state === "EN_RIESGO" || row.state === "PRUEBA").length,
    outOfReach: rows.filter((row) => row.state === "NO_ALCANZA" || row.state === "NO_CUMPLE")
      .length,
    average: people === 0 ? 0 : round2(rows.reduce((acc, row) => acc + row.total, 0) / people),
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

const DAY_MS = 86_400_000;

function closedNotices(term: TermLike, evaluated: boolean, now: Date): Notice[] {
  if (!term.permanenceClosedAt || !evaluated) {
    return [];
  }
  const daysSince = (now.getTime() - term.permanenceClosedAt.getTime()) / DAY_MS;
  return daysSince >= 0 && daysSince <= CLOSED_NOTICE_DAYS
    ? [{ kind: "TERM_CLOSED", values: { término: term.code } }]
    : [];
}

function committeeNoticeKind(
  item: CommitteeResult,
  term: TermLike,
  config: PermanenceConfig,
  today: string,
): NoticeKind | null {
  if (item.state === "NO_ALCANZA") {
    return "NO_ALCANZA";
  }
  if (daysBetween(today, term.endsOn) <= config.warningDays && item.total < item.threshold) {
    return "CLOSING_WARNING";
  }
  return today >= midpointDay(term.startsOn, term.endsOn) ? "MID_TERM" : null;
}

function committeeNotices(
  results: CommitteeResult[],
  term: TermLike,
  config: PermanenceConfig,
  today: string,
): Notice[] {
  return results.flatMap((item) => {
    const kind = committeeNoticeKind(item, term, config, today);
    if (!kind) {
      return [];
    }
    const values = {
      n: Math.round(item.total),
      umbral: item.threshold,
      m: Math.round(item.remaining),
      comité: item.committeeId,
    };
    return [{ kind, committeeId: item.committeeId, values }];
  });
}

function assemblyNotices(upcoming: MandatoryView["upcoming"], now: Date): Notice[] {
  return upcoming
    .filter((item) => new Date(item.startsAt).getTime() - now.getTime() <= DAY_MS)
    .map((item) => ({
      kind: "MANDATORY_ASSEMBLY",
      occasionId: item.occasionId,
      values: { asamblea: item.title, fecha: item.startsAt, lugar: item.location },
    }));
}

function evaluatorNotices(
  term: TermLike,
  config: PermanenceConfig,
  now: Date,
  pendingEvaluations: number,
): Notice[] {
  const { open, opensOn } = evaluationWindow(term, config, now);
  if (!open) {
    return term.permanenceClosedAt === null
      ? [{ kind: "EVALUATION_WINDOW_CLOSED", values: { fecha: opensOn } }]
      : [];
  }
  if (pendingEvaluations <= 0) {
    return [];
  }
  const justOpened = dayKey(now) <= addDays(opensOn, WINDOW_OPENED_DAYS);
  return [
    {
      kind: justOpened ? "EVALUATION_WINDOW_OPENED" : "EVALUATIONS_PENDING",
      values: { n: pendingEvaluations, fecha: term.endsOn, término: term.code },
    },
  ];
}

/** Avisos que Mi OE muestra y que `runNotices` manda por push. */
export function noticesFor(
  term: TermLike,
  result: PersonPermanence,
  config: PermanenceConfig,
  now: Date,
  context: NoticeContext = { pendingEvaluations: 0, isEvaluator: false },
): Notice[] {
  const progress =
    term.permanenceClosedAt === null
      ? [
          ...committeeNotices(result.results, term, config, dayKey(now)),
          ...assemblyNotices(result.mandatory.upcoming, now),
        ]
      : closedNotices(term, result.evaluated, now);
  return context.isEvaluator
    ? [...progress, ...evaluatorNotices(term, config, now, context.pendingEvaluations)]
    : progress;
}
