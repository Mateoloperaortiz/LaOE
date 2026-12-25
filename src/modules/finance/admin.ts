import { listAllCommittees, listCommitteesForSelection } from "@/modules/people";
import { namedOptions } from "@/shared/admin-kit/options";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { formatExactMoney } from "@/shared/lib/money";
import { BUDGET_KINDS, BUDGET_STATUSES } from "./domain/budget-pure";
import {
  type BudgetListRow,
  budgetKindLabel,
  budgetStatusLabel,
  getBudget,
  listBudgets,
} from "./domain/budget-reads";
import { type BudgetInput, budgetInputSchema } from "./domain/budgets";
import { createBudgetAs, updateBudgetAs } from "./domain/commands";

// Recurso Presupuestos del kit (ADR-059): ADMIN crea el ordinario del año y los extraordinarios;
// los rubros, aprobaciones, apertura, cierre y sanción viven en /admin/presupuestos/[id].

const [plural, singular] = tList("T-2200");
const [committeeLabel, yearLabel, statusLabel, notesLabel] = tList("T-2201");
const [kindLabel, titleLabel, submittedOnLabel] = tList("T-2288");

const statusOptions = BUDGET_STATUSES.map((value) => ({ value, label: budgetStatusLabel(value) }));
const kindOptions = BUDGET_KINDS.map((value) => ({ value, label: budgetKindLabel(value) }));

const STATUS_BADGE = { DRAFT: "sky", OPEN: "azul", CLOSED: "paper" } as const;

async function fields(): Promise<FieldDefinition[]> {
  const committees = await listCommitteesForSelection();
  return [
    {
      name: "committeeId",
      label: committeeLabel,
      type: "select",
      required: true,
      lockedOnEdit: true,
      options: namedOptions(committees),
    },
    { name: "year", label: yearLabel, type: "number", required: true, lockedOnEdit: true },
    {
      name: "kind",
      label: kindLabel,
      type: "select",
      required: true,
      lockedOnEdit: true,
      options: kindOptions,
      help: t("T-2305"),
    },
    { name: "title", label: titleLabel, type: "text" },
    { name: "submittedOn", label: submittedOnLabel, type: "date" },
    { name: "notes", label: notesLabel, type: "textarea", rows: 4 },
  ];
}

export const budgetsResource: ResourceDefinition<BudgetListRow, BudgetInput> = {
  key: "presupuestos",
  names: { plural, singular },
  basePath: "/admin/presupuestos",
  columns: [
    { key: "committee", label: committeeLabel, render: (row) => row.committeeName },
    { key: "year", label: yearLabel, render: (row) => row.year },
    {
      key: "kind",
      label: kindLabel,
      render: (row) =>
        row.kind === "EXTRAORDINARY"
          ? t("T-2309", { actividad: row.title })
          : budgetKindLabel(row.kind),
    },
    {
      key: "status",
      label: statusLabel,
      render: (row) => ({ text: budgetStatusLabel(row.status), badge: STATUS_BADGE[row.status] }),
    },
    {
      key: "assigned",
      label: tList("T-2191")[1],
      render: (row) => formatExactMoney(row.assignedTotal),
    },
    {
      key: "detail",
      label: tList("T-2302")[5],
      render: (row) => ({ text: tList("T-2302")[5], href: `/admin/presupuestos/${row.id}` }),
    },
  ],
  filters: async () => [
    { key: "status", label: statusLabel, options: statusOptions },
    { key: "kind", label: kindLabel, options: kindOptions },
    {
      key: "committeeId",
      label: committeeLabel,
      options: namedOptions(await listAllCommittees()),
    },
  ],
  schema: budgetInputSchema,
  fields,
  list: (params) =>
    listBudgets({
      q: params.q,
      committeeId: params.filters.committeeId,
      status: params.filters.status,
      kind: params.filters.kind,
      page: params.page,
      pageSize: params.pageSize,
    }),
  get: getBudget,
  toFormValues: (row) => ({
    committeeId: row.committeeId,
    year: String(row.year),
    kind: row.kind,
    title: row.title,
    submittedOn: row.submittedOn ?? "",
    notes: row.notes,
  }),
  create: createBudgetAs,
  update: updateBudgetAs,
  personalData: false,
  exportRow: (row) => ({
    comité: row.committeeName,
    año: row.year,
    tipo: budgetKindLabel(row.kind),
    actividad: row.title,
    estado: budgetStatusLabel(row.status),
    asignado: row.assignedTotal,
    sanción: row.sanctionPercent,
    presentado: row.submittedOn,
    aprobación_desarrollo_estudiantil: row.studentDevelopmentApprovedOn,
    aprobación_vp_financiera: row.vpFinanceApprovedOn,
  }),
};
