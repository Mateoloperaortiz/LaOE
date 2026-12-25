import { roundToHundredths } from "@/shared/lib/round";
import {
  type Computation,
  isMacroeventGroup,
  type OccasionFilter,
  type Rule,
  type WorkGroupKind,
} from "./params";
import type {
  CriterionDetail,
  CriterionResult,
  GroupFact,
  GroupStanding,
  OccasionFact,
  PersonFacts,
  TermFacts,
  UpcomingOccasion,
} from "./permanence-types";

// Lo que una persona lleva en un criterio y lo que aún puede sumar: una función por tipo de cálculo.

interface Scoring {
  facts: TermFacts;
  person: PersonFacts;
  now: Date;
  /** Con el término cerrado no queda nada posible y los estados son finales. */
  closed: boolean;
  windowOpen: boolean;
}

/** Lo que da cada cálculo; `remaining` es lo que aún es posible con el término abierto. */
interface Outcome {
  achieved: number;
  remaining: number;
  detail: CriterionDetail;
}

type RuleOf<C extends Computation> = Extract<Rule, { computation: C }>;

export function sum(values: number[]): number {
  return roundToHundredths(values.reduce((acc, value) => acc + value, 0));
}

/** Lleva un puntaje al rango del criterio: de cero a su peso, con dos decimales. */
function capped(value: number, weight: number): number {
  return Math.min(weight, Math.max(0, roundToHundredths(value)));
}

export function byStart(a: OccasionFact, b: OccasionFact): number {
  return a.startsAt.getTime() - b.startsAt.getTime();
}

export function upcomingView(item: OccasionFact): UpcomingOccasion {
  return {
    occasionId: item.id,
    title: item.title,
    location: item.location,
    startsAt: item.startsAt.toISOString(),
  };
}

function isUpcoming(item: OccasionFact, now: Date): boolean {
  return item.startsAt > now && item.status !== "CLOSED";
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

interface CheckInCounts {
  attended: number;
  occurred: number;
  upcoming: UpcomingOccasion[];
  /** null cuando no hay información (nada ocurrió, nada programado, sin esperadas). */
  opportunities: number | null;
}

function countCheckIns(
  { facts, person, now }: Scoring,
  filter: OccasionFilter,
  ruleCommitteeId: string | null,
): CheckInCounts {
  const matching = facts.occasions.filter((item) => occasionMatches(item, filter, ruleCommitteeId));
  const occurred = matching.filter((item) => item.startsAt <= now).length;
  const upcoming = matching.filter((item) => isUpcoming(item, now)).sort(byStart);
  let opportunities: number | null = upcoming.length;
  if (filter.expectedCount !== undefined) {
    opportunities = Math.max(upcoming.length, filter.expectedCount - occurred);
  } else if (occurred === 0 && upcoming.length === 0) {
    opportunities = null;
  }
  return {
    attended: matching.filter((item) => person.attended.has(item.id)).length,
    occurred,
    upcoming: upcoming.slice(0, 3).map(upcomingView),
    opportunities,
  };
}

function canReach({ attended, opportunities }: CheckInCounts, minCount: number): boolean {
  return opportunities === null || attended + opportunities >= minCount;
}

/** Un macroevento cuenta una vez, ya sea por su GT o por su GAP. */
function groupIdentity(group: GroupFact): string {
  return isMacroeventGroup(group.kind) ? (group.macroeventId ?? group.id) : group.id;
}

function groupStanding(
  { facts, person }: Scoring,
  {
    groupKind,
    code,
    alsoCounts = [],
  }: {
    groupKind: WorkGroupKind;
    code?: string | undefined;
    alsoCounts?: readonly WorkGroupKind[] | undefined;
  },
): { groups: GroupStanding[]; goodCount: number; pendingCount: number } {
  // Un criterio fijado a un grupo concreto se evalúa contra ese grupo: el código ignora la
  // equivalencia de ADR-071.
  const kinds = code ? [groupKind] : [groupKind, ...alsoCounts];
  const byId = new Map(
    facts.groups
      .filter((item) => kinds.includes(item.kind) && (!code || item.code === code))
      .map((item) => [item.id, item]),
  );
  const groups: GroupStanding[] = [];
  const good = new Set<string>();
  const pending = new Set<string>();
  for (const { groupId, evaluation, leftAt } of person.groupMemberships) {
    const group = byId.get(groupId);
    if (!group || (leftAt && evaluation === "PENDING")) {
      continue;
    }
    groups.push({
      groupId,
      name: group.name,
      equivalentKind: group.kind === groupKind ? null : group.kind,
      evaluation,
      evaluatorIds: group.evaluatorIds,
    });
    if (evaluation === "GOOD") {
      good.add(groupIdentity(group));
    } else if (evaluation === "PENDING") {
      pending.add(groupIdentity(group));
    }
  }
  return {
    groups,
    goodCount: good.size,
    pendingCount: [...pending].filter((id) => !good.has(id)).length,
  };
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

function groupAchieved(
  params: RuleOf<"GROUP_EVALUATED">["params"],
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

function checkInCount(rule: RuleOf<"CHECKIN_COUNT">, scoring: Scoring): Outcome {
  const { weight } = rule;
  const { perUnit } = rule.params;
  const { attended, occurred, upcoming, opportunities } = countCheckIns(
    scoring,
    rule.params,
    rule.committeeId,
  );
  const achieved = capped(perUnit * attended, weight);
  const left = weight - achieved;
  return {
    achieved,
    remaining:
      opportunities === null
        ? roundToHundredths(left)
        : capped(Math.min(left, perUnit * opportunities), weight),
    detail: { type: "CHECKIN_COUNT", attended, perUnit, occurred, upcoming, opportunities },
  };
}

function checkInThreshold(rule: RuleOf<"CHECKIN_THRESHOLD">, scoring: Scoring): Outcome {
  const { minCount } = rule.params;
  const counts = countCheckIns(scoring, rule.params, rule.committeeId);
  const { attended, occurred, upcoming, opportunities } = counts;
  const reached = attended >= minCount;
  return {
    achieved: reached ? rule.weight : 0,
    remaining: !reached && canReach(counts, minCount) ? rule.weight : 0,
    detail: { type: "CHECKIN_THRESHOLD", attended, minCount, occurred, upcoming, opportunities },
  };
}

function checkInRate(rule: RuleOf<"CHECKIN_RATE">, { facts, person, now }: Scoring): Outcome {
  const { weight } = rule;
  const membership = person.committees.find((item) => item.committeeId === rule.committeeId);
  const eligible = facts.occasions.filter(
    (item) =>
      item.status !== "CANCELLED" &&
      item.category === rule.params.category &&
      item.committeeId === rule.committeeId &&
      membership !== undefined &&
      !(membership.joinedAt && membership.joinedAt > item.startsAt) &&
      !(membership.leftAt && membership.leftAt <= item.startsAt),
  );
  // Una reunión con excusa aceptada sale del denominador.
  const meetings = eligible.filter((item) => item.startsAt <= now && !person.excused.has(item.id));
  const held = meetings.length;
  const attended = meetings.filter((item) => person.attended.has(item.id)).length;
  const future = eligible.filter((item) => isUpcoming(item, now)).length;
  const rate = held === 0 ? 0 : attended / held;
  const achieved = capped(weight * rate, weight);
  let remaining = weight;
  if (held + future > 0) {
    const projected = (attended + future) / (held + future);
    remaining = capped(weight * projected - achieved, weight);
  }
  return {
    achieved,
    remaining,
    detail: { type: "CHECKIN_RATE", attended, held, future, rate: roundToHundredths(rate) },
  };
}

function groupEvaluated(rule: RuleOf<"GROUP_EVALUATED">, scoring: Scoring): Outcome {
  const { weight, params } = rule;
  const { groups, goodCount, pendingCount } = groupStanding(scoring, params);
  const { achieved: raw, tier } = groupAchieved(params, weight, goodCount);
  const achieved = capped(raw, weight);
  const potential = groupAchieved(params, weight, goodCount + pendingCount).achieved;
  return {
    achieved,
    remaining: scoring.windowOpen
      ? capped(potential - achieved, weight)
      : roundToHundredths(weight - achieved),
    detail: { type: "GROUP_EVALUATED", groups, goodCount, pendingCount, tier },
  };
}

function composite(rule: RuleOf<"COMPOSITE">, scoring: Scoring): Outcome {
  const { checkIns } = rule.params;
  const { minCount } = checkIns;
  const counts = countCheckIns(scoring, checkIns, rule.committeeId);
  const { groups, goodCount, pendingCount } = groupStanding(scoring, rule.params.group);
  const group =
    groups.find((item) => item.evaluation === "GOOD") ??
    groups.find((item) => item.evaluation === "PENDING") ??
    groups[0] ??
    null;
  const eitherEvidence = rule.params.eitherEvidence === true;
  const meets = (checkInsOk: boolean, groupOk: boolean) =>
    eitherEvidence ? checkInsOk || groupOk : checkInsOk && groupOk;
  const good = goodCount >= 1;
  const fulfilled = meets(counts.attended >= minCount, good);
  const possible = meets(
    canReach(counts, minCount),
    good || !scoring.windowOpen || pendingCount > 0,
  );
  return {
    achieved: fulfilled ? rule.weight : 0,
    remaining: !fulfilled && possible ? rule.weight : 0,
    detail: {
      type: "COMPOSITE",
      attended: counts.attended,
      minCount,
      ...(eitherEvidence ? { eitherEvidence } : {}),
      upcoming: counts.upcoming,
      group,
    },
  };
}

function leaderScore(rule: RuleOf<"LEADER_SCORE">, { person }: Scoring): Outcome {
  const { weight } = rule;
  const { mandatory } = rule.params;
  const score = person.leaderScores.find((item) => item.ruleId === rule.id);
  const achieved = capped(score?.value ?? (mandatory ? weight : 0), weight);
  return {
    achieved,
    remaining: roundToHundredths(weight - achieved),
    detail: {
      type: "LEADER_SCORE",
      value: score?.value ?? null,
      note: score?.note ?? null,
      scoredAt: score?.scoredAt.toISOString() ?? null,
      mandatory,
    },
  };
}

function manual(rule: RuleOf<"MANUAL">, { person }: Scoring): Outcome {
  const credit = person.credits.find((item) => item.ruleId === rule.id);
  const achieved = capped(credit?.value ?? 0, rule.weight);
  return {
    achieved,
    remaining: roundToHundredths(rule.weight - achieved),
    detail: { type: "MANUAL", credited: credit?.value ?? null, reason: credit?.reason ?? null },
  };
}

function outcomeOf(rule: Rule, scoring: Scoring): Outcome {
  switch (rule.computation) {
    case "CHECKIN_COUNT":
      return checkInCount(rule, scoring);
    case "CHECKIN_THRESHOLD":
      return checkInThreshold(rule, scoring);
    case "CHECKIN_RATE":
      return checkInRate(rule, scoring);
    case "GROUP_EVALUATED":
      return groupEvaluated(rule, scoring);
    case "COMPOSITE":
      return composite(rule, scoring);
    case "LEADER_SCORE":
      return leaderScore(rule, scoring);
    case "MANUAL":
      return manual(rule, scoring);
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
    const applied = Math.min(value, roundToHundredths(criterion.weight - achieved));
    achieved = roundToHundredths(achieved + applied);
    return { id, reason, value, applied };
  });
  return {
    ...criterion,
    achieved,
    remaining: Math.min(criterion.remaining, roundToHundredths(criterion.weight - achieved)),
    bonusBreakdown: { baseAchieved: criterion.achieved, grants: detail },
  };
}

/** El resultado de un criterio, con sus bonos aplicados. */
export function criterionResult(rule: Rule, scoring: Scoring): CriterionResult {
  const { achieved, remaining, detail } = outcomeOf(rule, scoring);
  const criterion: CriterionResult = {
    ruleId: rule.id,
    key: rule.key,
    label: rule.label,
    computation: rule.computation,
    weight: rule.weight,
    achieved,
    remaining: scoring.closed ? 0 : remaining,
    detail,
  };
  return withBonuses(criterion, scoring.person.bonuses);
}
