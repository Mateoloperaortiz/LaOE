import { and, asc, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { containsText } from "@/db/filters";
import { type Page, type PageRequest, readPage } from "@/db/rows";
import { tLabels } from "@/shared/copy";
import {
  budgetExpense,
  budgetKind,
  budgetLine,
  budgetPrerequest,
  budgetStatus,
  budgetTransfer,
  committeeBudget,
  eventApproval,
} from "../schema";
import { type BudgetApprovalRecord, budgetApprovalHistory } from "./budget-approvals";
import {
  type BudgetTotals,
  committedOf,
  type LineSummary,
  summarizeLines,
  totalsOf,
} from "./budget-pure";
import { withCommittees } from "./committees";

// Presupuestos (ADR-059, ADR-060): los lleva ADMIN, salvo la aprobación de la VP Financiera, que se
// pide como aval y la decide el cargo (ADR-208). Cada comando audita `budget.*`; no emite eventos.

export const BUDGET_KINDS = budgetKind.enumValues;
export const BUDGET_STATUSES = budgetStatus.enumValues;

type BudgetRow = typeof committeeBudget.$inferSelect;
export type BudgetLineRow = typeof budgetLine.$inferSelect;

export interface BudgetListRow extends BudgetRow {
  committeeName: string;
  committeeSlug: string;
  assignedTotal: number;
}

interface BudgetListParams extends PageRequest {
  q: string;
  committeeId?: string | undefined;
  status?: string | undefined;
  kind?: string | undefined;
}

const assignedTotal = sql<number>`coalesce((select sum(${budgetLine.assigned}) from ${budgetLine} where ${budgetLine.budgetId} = ${committeeBudget.id}), 0)`;

const listColumns = {
  ...getTableColumns(committeeBudget),
  assignedTotal: assignedTotal.mapWith(Number),
};

export async function listBudgets(params: BudgetListParams): Promise<Page<BudgetListRow>> {
  const status = BUDGET_STATUSES.find((value) => value === params.status);
  const kind = BUDGET_KINDS.find((value) => value === params.kind);
  const where = and(
    containsText(params.q, committeeBudget.title, committeeBudget.notes),
    params.committeeId ? eq(committeeBudget.committeeId, params.committeeId) : undefined,
    status && eq(committeeBudget.status, status),
    kind && eq(committeeBudget.kind, kind),
  );
  const db = getDb();
  const { rows, total } = await readPage(
    params,
    db
      .select(listColumns)
      .from(committeeBudget)
      .where(where)
      .orderBy(
        desc(committeeBudget.year),
        asc(committeeBudget.committeeId),
        asc(committeeBudget.kind),
      ),
    db.$count(committeeBudget, where),
  );
  return { rows: await withCommittees(rows), total };
}

export async function getBudget(id: string): Promise<BudgetListRow | null> {
  const rows = await getDb()
    .select(listColumns)
    .from(committeeBudget)
    .where(eq(committeeBudget.id, id))
    .limit(1);
  const [budget] = await withCommittees(rows);
  return budget ?? null;
}

/** Los presupuestos de un comité en un año: el ordinario y los extraordinarios. */
export async function listCommitteeBudgets(
  committeeId: string,
  year: number,
): Promise<BudgetListRow[]> {
  const rows = await getDb()
    .select(listColumns)
    .from(committeeBudget)
    .where(and(eq(committeeBudget.committeeId, committeeId), eq(committeeBudget.year, year)))
    .orderBy(asc(committeeBudget.kind), asc(committeeBudget.createdAt));
  return withCommittees(rows);
}

type ExpenseView = typeof budgetExpense.$inferSelect & {
  lineName: string;
  approvalTitle: string | null;
};

type TransferView = typeof budgetTransfer.$inferSelect & {
  fromLineName: string;
  toLineName: string;
  approvalTitle: string | null;
};

export interface BudgetSummary {
  budget: BudgetListRow;
  lines: LineSummary[];
  rawLines: BudgetLineRow[];
  totals: BudgetTotals;
  prerequests: (typeof budgetPrerequest.$inferSelect)[];
  eventApprovals: (typeof eventApproval.$inferSelect)[];
  expenses: ExpenseView[];
  transfers: TransferView[];
  budgetApprovals: BudgetApprovalRecord[];
}

/** Todo lo de un presupuesto para el detalle de ADMIN y el área Finanzas del comité. */
export async function getBudgetSummary(id: string): Promise<BudgetSummary | null> {
  const budget = await getBudget(id);
  if (!budget) {
    return null;
  }
  const db = getDb();
  const [budgetApprovals, rawLines, expenses, transfers, prerequests, eventApprovals] =
    await Promise.all([
      budgetApprovalHistory(id, budget.committeeId),
      db
        .select()
        .from(budgetLine)
        .where(eq(budgetLine.budgetId, id))
        .orderBy(asc(budgetLine.sortOrder), asc(budgetLine.name)),
      db
        .select()
        .from(budgetExpense)
        .where(eq(budgetExpense.budgetId, id))
        .orderBy(desc(budgetExpense.spentOn), desc(budgetExpense.createdAt)),
      db
        .select()
        .from(budgetTransfer)
        .where(eq(budgetTransfer.budgetId, id))
        .orderBy(desc(budgetTransfer.createdAt)),
      db
        .select()
        .from(budgetPrerequest)
        .where(eq(budgetPrerequest.budgetId, id))
        .orderBy(desc(budgetPrerequest.month)),
      db
        .select()
        .from(eventApproval)
        .where(eq(eventApproval.committeeId, budget.committeeId))
        .orderBy(desc(eventApproval.requestedAt)),
    ]);
  const lineName = (lineId: string) => rawLines.find((line) => line.id === lineId)?.name ?? "";
  const approvalTitle = (approvalId: string | null) =>
    eventApprovals.find((item) => item.id === approvalId)?.title ?? null;
  const lines = summarizeLines(
    { lines: rawLines, expenses, transfers, committed: committedOf(budgetApprovals) },
    budget.sanctionPercent,
  );
  return {
    budget,
    budgetApprovals,
    lines,
    rawLines,
    totals: totalsOf(lines),
    prerequests,
    eventApprovals,
    expenses: expenses.map((item) => ({
      ...item,
      lineName: lineName(item.lineId),
      approvalTitle: approvalTitle(item.approvalId),
    })),
    transfers: transfers.map((item) => ({
      ...item,
      fromLineName: lineName(item.fromLineId),
      toLineName: lineName(item.toLineId),
      approvalTitle: approvalTitle(item.approvalId),
    })),
  };
}

export function budgetKindLabel(kind: BudgetRow["kind"]): string {
  return tLabels("T-2286", BUDGET_KINDS)[kind] ?? kind;
}

export function budgetStatusLabel(status: BudgetRow["status"]): string {
  return tLabels("T-2202", BUDGET_STATUSES)[status] ?? status;
}
