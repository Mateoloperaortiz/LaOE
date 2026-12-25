import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { OWN_DATA_QUERY_LIMIT, ownDataCollections } from "@/shared/lib/own-data";
import {
  leaderScore,
  manualCredit,
  permanenceBonus,
  permanenceBonusAllocation,
  permanenceDecision,
  permanenceSnapshot,
  workGroup,
  workGroupEvaluator,
  workGroupMembership,
} from "../schema";
import type { CriterionResult, GroupStanding } from "./permanence-types";
import { committeeResultSchema, criterionSchema, mandatorySchema } from "./snapshot-pure";

function ownGroup({ groupId, evaluation, equivalentKind }: GroupStanding) {
  return { groupId, evaluation, equivalentKind };
}

function ownDetail(detail: CriterionResult["detail"]) {
  switch (detail.type) {
    case "CHECKIN_COUNT":
      return {
        type: detail.type,
        attended: detail.attended,
        perUnit: detail.perUnit,
        occurred: detail.occurred,
        opportunities: detail.opportunities,
      };
    case "CHECKIN_THRESHOLD":
      return {
        type: detail.type,
        attended: detail.attended,
        minCount: detail.minCount,
        occurred: detail.occurred,
        opportunities: detail.opportunities,
      };
    case "CHECKIN_RATE":
      return {
        type: detail.type,
        attended: detail.attended,
        held: detail.held,
        future: detail.future,
        rate: detail.rate,
      };
    case "GROUP_EVALUATED":
      return {
        type: detail.type,
        goodCount: detail.goodCount,
        pendingCount: detail.pendingCount,
        tier: detail.tier,
        groups: detail.groups.map(ownGroup),
      };
    case "COMPOSITE":
      return {
        type: detail.type,
        attended: detail.attended,
        minCount: detail.minCount,
        group: detail.group ? ownGroup(detail.group) : null,
      };
    case "LEADER_SCORE":
      return {
        type: detail.type,
        value: detail.value,
        scoredAt: detail.scoredAt,
        mandatory: detail.mandatory,
      };
    case "MANUAL":
      return { type: detail.type, credited: detail.credited };
  }
}

function ownCriterion(row: CriterionResult) {
  return {
    ruleId: row.ruleId,
    key: row.key,
    computation: row.computation,
    weight: row.weight,
    achieved: row.achieved,
    remaining: row.remaining,
    ...(row.bonusBreakdown
      ? {
          bonusBreakdown: {
            baseAchieved: row.bonusBreakdown.baseAchieved,
            grants: row.bonusBreakdown.grants.map(({ id, value, applied }) => ({
              id,
              value,
              applied,
            })),
          },
        }
      : {}),
    detail: ownDetail(row.detail),
  };
}

const SNAPSHOT_COLUMNS = {
  id: permanenceSnapshot.id,
  termId: permanenceSnapshot.termId,
  status: permanenceSnapshot.status,
  isNew: permanenceSnapshot.isNew,
  probation: permanenceSnapshot.probation,
  expulsionWarning: permanenceSnapshot.expulsionWarning,
  generalTotal: permanenceSnapshot.generalTotal,
  generalMax: permanenceSnapshot.generalMax,
  general: permanenceSnapshot.general,
  results: permanenceSnapshot.results,
  mandatory: permanenceSnapshot.mandatory,
  computedAt: permanenceSnapshot.computedAt,
  frozenAt: permanenceSnapshot.frozenAt,
};

type StoredSnapshot = Pick<typeof permanenceSnapshot.$inferSelect, keyof typeof SNAPSHOT_COLUMNS>;

/** Un snapshot propio; una parte que no valida se entrega como no disponible, no vacía. */
function ownSnapshot(row: StoredSnapshot) {
  const general = z.array(criterionSchema).safeParse(row.general);
  const results = z.array(committeeResultSchema).safeParse(row.results);
  const mandatory = mandatorySchema.safeParse(row.mandatory);
  return {
    id: row.id,
    termId: row.termId,
    status: row.status,
    isNew: row.isNew,
    probation: row.probation,
    expulsionWarning: row.expulsionWarning,
    generalTotal: row.generalTotal,
    generalMax: row.generalMax,
    computedAt: row.computedAt,
    frozenAt: row.frozenAt,
    generalAvailable: general.success,
    general: general.success ? general.data.map(ownCriterion) : null,
    resultsAvailable: results.success,
    results: results.success
      ? results.data.map((result) => ({
          committeeId: result.committeeId,
          transferredIn: result.transferredIn,
          condition: result.condition,
          threshold: result.threshold,
          committeeTotal: result.committeeTotal,
          committeeMax: result.committeeMax,
          total: result.total,
          remaining: result.remaining,
          margin: result.margin,
          state: result.state,
          finalState: result.finalState,
          criteria: result.criteria.map(ownCriterion),
        }))
      : null,
    mandatoryAvailable: mandatory.success,
    mandatory: mandatory.success
      ? {
          required: mandatory.data.required,
          attended: mandatory.data.attended,
          met: mandatory.data.met,
          missing: mandatory.data.missing,
          lost: mandatory.data.lost,
          excused: mandatory.data.excused,
          induction: mandatory.data.induction,
        }
      : null,
  };
}

/** Puntajes y cierres propios; no incorpora evaluadores, observaciones ni JSON sin validar. */
export async function collectOwnPermanenceData(personId: string) {
  const db = getDb();
  const [
    snapshots,
    permanenceDecisions,
    leaderScores,
    manualCredits,
    permanenceBonuses,
    workGroupMemberships,
    workGroupEvaluations,
    workGroupLeaderships,
  ] = await Promise.all([
    db
      .select(SNAPSHOT_COLUMNS)
      .from(permanenceSnapshot)
      .where(eq(permanenceSnapshot.personId, personId))
      .orderBy(desc(permanenceSnapshot.computedAt), desc(permanenceSnapshot.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: permanenceDecision.id,
        termId: permanenceDecision.termId,
        committeeId: permanenceDecision.committeeId,
        proposed: permanenceDecision.proposed,
        decision: permanenceDecision.decision,
        proposalReason: permanenceDecision.proposalReason,
        decidedAt: permanenceDecision.decidedAt,
        appliedAt: permanenceDecision.appliedAt,
        createdAt: permanenceDecision.createdAt,
      })
      .from(permanenceDecision)
      .where(eq(permanenceDecision.personId, personId))
      .orderBy(desc(permanenceDecision.createdAt), desc(permanenceDecision.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: leaderScore.id,
        termId: leaderScore.termId,
        ruleId: leaderScore.ruleId,
        value: leaderScore.value,
        scoredAt: leaderScore.scoredAt,
        createdAt: leaderScore.createdAt,
        updatedAt: leaderScore.updatedAt,
      })
      .from(leaderScore)
      .where(eq(leaderScore.personId, personId))
      .orderBy(desc(leaderScore.createdAt), desc(leaderScore.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: manualCredit.id,
        termId: manualCredit.termId,
        ruleId: manualCredit.ruleId,
        value: manualCredit.value,
        createdAt: manualCredit.createdAt,
        updatedAt: manualCredit.updatedAt,
      })
      .from(manualCredit)
      .where(eq(manualCredit.personId, personId))
      .orderBy(desc(manualCredit.createdAt), desc(manualCredit.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: permanenceBonus.id,
        termId: permanenceBonus.termId,
        createdAt: permanenceBonus.createdAt,
        allocations: sql<Array<{ ruleId: string; value: number }>>`
          jsonb_agg(jsonb_build_object('ruleId', ${permanenceBonusAllocation.ruleId}, 'value', ${permanenceBonusAllocation.value})
            order by ${permanenceBonusAllocation.ruleId})
        `,
      })
      .from(permanenceBonus)
      .innerJoin(
        permanenceBonusAllocation,
        eq(permanenceBonusAllocation.bonusId, permanenceBonus.id),
      )
      .where(eq(permanenceBonus.personId, personId))
      .groupBy(permanenceBonus.id)
      .orderBy(desc(permanenceBonus.createdAt), desc(permanenceBonus.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: workGroupMembership.id,
        groupId: workGroupMembership.groupId,
        joinedAt: workGroupMembership.joinedAt,
        leftAt: workGroupMembership.leftAt,
        areas: workGroupMembership.areas,
        evaluation: workGroupMembership.evaluation,
        evaluatedAt: workGroupMembership.evaluatedAt,
        createdAt: workGroupMembership.createdAt,
      })
      .from(workGroupMembership)
      .where(eq(workGroupMembership.personId, personId))
      .orderBy(desc(workGroupMembership.createdAt), desc(workGroupMembership.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: workGroupEvaluator.id,
        groupId: workGroupEvaluator.groupId,
        createdAt: workGroupEvaluator.createdAt,
      })
      .from(workGroupEvaluator)
      .where(eq(workGroupEvaluator.personId, personId))
      .orderBy(desc(workGroupEvaluator.createdAt), desc(workGroupEvaluator.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: workGroup.id,
        termId: workGroup.termId,
        kind: workGroup.kind,
        name: workGroup.name,
        code: workGroup.code,
        editionId: workGroup.editionId,
        eventId: workGroup.eventId,
        createdAt: workGroup.createdAt,
        updatedAt: workGroup.updatedAt,
      })
      .from(workGroup)
      .where(eq(workGroup.leaderPersonId, personId))
      .orderBy(desc(workGroup.createdAt), desc(workGroup.id))
      .limit(OWN_DATA_QUERY_LIMIT),
  ]);
  return ownDataCollections({
    permanenceSnapshots: snapshots.map(ownSnapshot),
    permanenceDecisions,
    leaderScores,
    manualCredits,
    permanenceBonuses,
    workGroupMemberships,
    workGroupEvaluations,
    workGroupLeaderships,
  });
}
