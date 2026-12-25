import { z } from "zod";
import { runCommand } from "@/db/tx";
import { getPeopleByIds, listCommitteesForSelection, personNameOf } from "@/modules/people";
import { listAllTerms } from "@/modules/terms";
import { namedOptions, optionsOf, termOptions } from "@/shared/admin-kit/options";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  COLLECTIVE_GOAL_METRICS,
  type CollectiveGoalRow,
  createGoal,
  type GoalInput,
  getGoal,
  listGoals,
  updateGoal,
} from "../domain/goals";
import {
  createThresholdReward,
  getThresholdReward,
  getThresholdRewardClaim,
  listThresholdRewardClaims,
  listThresholdRewards,
  markThresholdRewardDelivered,
  type ThresholdRewardClaimRow,
  type ThresholdRewardInput,
  type ThresholdRewardRow,
  updateThresholdReward,
} from "../domain/threshold-rewards";
import { type Empty, readOnly } from "./shared";

// La capa social en la Operación (ADR-177): metas colectivas, recompensas por umbral y sus entregas.

const [goalsPlural, goalsSingular] = tList("T-4986");
const goalLabels = tList("T-4987");
const goalMetricLabels = tLabels("T-4977", COLLECTIVE_GOAL_METRICS);
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const goalInputSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    metric: z.enum(COLLECTIVE_GOAL_METRICS),
    target: z.coerce.number().int().min(1).max(1_000_000),
    committeeId: z.string().trim().min(1).optional(),
    startsOn: z.string().regex(DAY_PATTERN),
    endsOn: z.string().regex(DAY_PATTERN),
  })
  .refine((input) => input.endsOn >= input.startsOn, { path: ["endsOn"] });

export const collectiveGoalsResource: ResourceDefinition<CollectiveGoalRow, GoalInput> = {
  key: "metas-colectivas",
  names: { plural: goalsPlural, singular: goalsSingular },
  basePath: "/admin/gamificacion/metas",
  columns: [
    { key: "title", label: goalLabels[0], render: (row) => row.title },
    {
      key: "metric",
      label: goalLabels[1],
      render: (row) => goalMetricLabels[row.metric] ?? row.metric,
    },
    { key: "target", label: goalLabels[2], render: (row) => row.target },
    {
      key: "dates",
      label: `${goalLabels[4]} – ${goalLabels[5]}`,
      render: (row) => `${row.startsOn} – ${row.endsOn}`,
    },
  ],
  schema: goalInputSchema,
  fields: async () => {
    const committees = await listCommitteesForSelection();
    return [
      { name: "title", label: goalLabels[0], type: "text", required: true },
      {
        name: "metric",
        label: goalLabels[1],
        type: "select",
        required: true,
        options: optionsOf(COLLECTIVE_GOAL_METRICS, goalMetricLabels),
      },
      { name: "target", label: goalLabels[2], type: "number", required: true },
      {
        name: "committeeId",
        label: goalLabels[3],
        type: "select",
        options: namedOptions(committees),
      },
      { name: "startsOn", label: goalLabels[4], type: "date", required: true },
      { name: "endsOn", label: goalLabels[5], type: "date", required: true },
    ];
  },
  list: listGoals,
  get: getGoal,
  toFormValues: (row) => ({
    title: row.title,
    metric: row.metric,
    target: String(row.target),
    committeeId: row.committeeId ?? "",
    startsOn: row.startsOn,
    endsOn: row.endsOn,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createGoal(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateGoal(ctx, id, input)),
  inlineEdit: { title: "title", target: "target" },
  personalData: false,
  exportRow: (row) => ({
    titulo: row.title,
    metrica: row.metric,
    meta: row.target,
    comite: row.committeeId,
    desde: row.startsOn,
    hasta: row.endsOn,
  }),
};

const [rewardsPlural, rewardsSingular] = tList("T-4988");
const rewardLabels = tList("T-4989");

const rewardInputSchema = z.object({
  termId: z.string().trim().min(1),
  points: z.coerce.number().int().min(1).max(100_000),
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
});

export const thresholdRewardsResource: ResourceDefinition<
  ThresholdRewardRow,
  ThresholdRewardInput
> = {
  key: "recompensas",
  names: { plural: rewardsPlural, singular: rewardsSingular },
  basePath: "/admin/gamificacion/recompensas",
  columns: [
    { key: "title", label: rewardLabels[2], render: (row) => row.title },
    { key: "points", label: rewardLabels[1], render: (row) => row.points },
  ],
  schema: rewardInputSchema,
  fields: async () => [
    {
      name: "termId",
      label: rewardLabels[0],
      type: "select",
      required: true,
      options: termOptions(await listAllTerms()),
    },
    { name: "points", label: rewardLabels[1], type: "number", required: true },
    { name: "title", label: rewardLabels[2], type: "text", required: true },
    { name: "description", label: rewardLabels[3], type: "textarea" },
  ],
  list: listThresholdRewards,
  get: getThresholdReward,
  toFormValues: (row) => ({
    termId: row.termId,
    points: String(row.points),
    title: row.title,
    description: row.description,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createThresholdReward(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateThresholdReward(ctx, id, input)),
  inlineEdit: { title: "title", points: "points" },
  personalData: false,
  exportRow: (row) => ({ titulo: row.title, puntos: row.points, semestre: row.termId }),
};

const [
  claimsPlural,
  claimsSingular,
  claimPersonLabel,
  claimRewardLabel,
  claimedLabel,
  deliveredLabel,
  markDeliveredLabel,
  pendingLabel,
] = tList("T-4990");

interface RewardClaimView extends ThresholdRewardClaimRow {
  personName: string;
}

async function claimViews(rows: ThresholdRewardClaimRow[]): Promise<RewardClaimView[]> {
  const people = await getPeopleByIds(rows.map((row) => row.personId));
  return rows.map((row) => ({
    ...row,
    personName: personNameOf(people, row.personId),
  }));
}

export const rewardClaimsResource: ResourceDefinition<RewardClaimView, Empty> = {
  key: "entregas-de-recompensas",
  names: { plural: claimsPlural, singular: claimsSingular },
  basePath: "/admin/gamificacion/entregas",
  columns: [
    { key: "person", label: claimPersonLabel, render: (row) => row.personName },
    { key: "reward", label: claimRewardLabel, render: (row) => row.rewardTitle },
    {
      key: "claimedAt",
      label: claimedLabel,
      render: (row) => formatDateTime(row.claimedAt),
    },
    {
      key: "deliveredAt",
      label: deliveredLabel,
      render: (row) =>
        row.deliveredAt
          ? formatDateTime(row.deliveredAt)
          : { text: pendingLabel, badge: "naranja" },
    },
  ],
  filters: [
    {
      key: "estado",
      label: deliveredLabel,
      options: [
        { value: "pendiente", label: pendingLabel },
        { value: "entregada", label: deliveredLabel },
      ],
    },
  ],
  list: async (params) => {
    const state = params.filters.estado;
    const result = await listThresholdRewardClaims({
      ...params,
      pending: state === "pendiente" ? true : state === "entregada" ? false : null,
    });
    return { total: result.total, rows: await claimViews(result.rows) };
  },
  ...readOnly,
  get: async (id) => {
    const row = await getThresholdRewardClaim(id);
    return row ? ((await claimViews([row]))[0] ?? null) : null;
  },
  rowActions: [
    { key: "deliver", label: markDeliveredLabel, applies: (row) => row.deliveredAt === null },
  ],
  batchActions: ["deliver"],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "deliver") {
      await runCommand(actor, (ctx) => markThresholdRewardDelivered(ctx, id));
    }
  },
  personalData: true,
  exportRow: (row) => ({
    persona: row.personName,
    recompensa: row.rewardTitle,
    reclamada: formatDateTime(row.claimedAt),
    entregada: row.deliveredAt ? formatDateTime(row.deliveredAt) : null,
  }),
};
