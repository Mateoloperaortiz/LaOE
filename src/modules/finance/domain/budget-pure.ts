import { roundToHundredths } from "@/shared/lib/round";
import type { budgetApproval } from "../schema";

// Presupuesto del comité sin I/O (ADR-059, ADR-060): disponible por rubro, totales, sanción por
// presentación tardía y la clave del mes de un gasto. Lo comprometido por las compras aprobadas sin
// pago descuenta el disponible (ADR-207).

export const APPROVERS = ["STUDENT_DEVELOPMENT", "VP_FINANCE"] as const;

/** No presentar el presupuesto a tiempo sin aplazamiento descuenta el 10 % (Regl. art. 67). */
export const LATE_BUDGET_SANCTION_PERCENT = 10;

interface LineLike {
  id: string;
  name: string;
  assigned: number;
  sortOrder: number;
}

/** Lo que un rubro gasta, o lo que le aparta una compra aprobada. */
interface LineAmount {
  lineId: string;
  amount: number;
}

interface TransferLike {
  fromLineId: string;
  toLineId: string;
  amount: number;
}

/** Los rubros de un presupuesto y todo lo que mueve su disponible. */
export interface BudgetMovements {
  lines: readonly LineLike[];
  expenses: readonly LineAmount[];
  transfers: readonly TransferLike[];
  committed: readonly LineAmount[];
}

export interface LineSummary {
  id: string;
  name: string;
  /** Lo asignado ya con la sanción descontada, si la hay. */
  assigned: number;
  spent: number;
  transferredIn: number;
  transferredOut: number;
  /** Lo apartado por las compras aprobadas que todavía no se pagan. */
  committed: number;
  available: number;
}

export interface BudgetTotals {
  assigned: number;
  spent: number;
  committed: number;
  available: number;
}

/**
 * Lo que apartan las compras: las aprobadas, sin pago y sin anular. La pendiente no aparta, igual
 * que la reasignación pendiente (ADR-199).
 */
export function committedOf(
  rows: readonly Pick<
    typeof budgetApproval.$inferSelect,
    "status" | "expenseId" | "cancellation" | "proposal"
  >[],
): LineAmount[] {
  return rows.flatMap((row) =>
    row.status === "APPROVED" &&
    row.expenseId === null &&
    row.cancellation === null &&
    row.proposal.kind === "PURCHASE"
      ? [{ lineId: row.proposal.lineId, amount: row.proposal.amount }]
      : [],
  );
}

function totalAmount(rows: readonly { amount: number }[]): number {
  return roundToHundredths(rows.reduce((sum, row) => sum + row.amount, 0));
}

/** Lo asignado tras la sanción por presentación tardía (Regl. art. 67), a dos decimales. */
export function sanctioned(assigned: number, percent: number): number {
  return roundToHundredths(assigned * (1 - Math.min(Math.max(percent, 0), 100) / 100));
}

/**
 * Disponible = asignado + traslados recibidos − traslados salientes − gastos − comprometido
 * (ADR-059, con lo comprometido de ADR-207). Una solicitud pendiente no aparta nada.
 */
export function summarizeLines(
  { lines, expenses, transfers, committed }: BudgetMovements,
  sanctionPercent: number,
): LineSummary[] {
  return [...lines]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "es"))
    .map((line) => {
      const assigned = sanctioned(line.assigned, sanctionPercent);
      const spent = totalAmount(expenses.filter((item) => item.lineId === line.id));
      const transferredIn = totalAmount(transfers.filter((item) => item.toLineId === line.id));
      const transferredOut = totalAmount(transfers.filter((item) => item.fromLineId === line.id));
      const reserved = totalAmount(committed.filter((item) => item.lineId === line.id));
      return {
        id: line.id,
        name: line.name,
        assigned,
        spent,
        transferredIn,
        transferredOut,
        committed: reserved,
        available: roundToHundredths(assigned + transferredIn - transferredOut - spent - reserved),
      };
    });
}

export function availableOf(
  lineId: string,
  movements: BudgetMovements,
  sanctionPercent: number,
): number {
  return (
    summarizeLines(movements, sanctionPercent).find((line) => line.id === lineId)?.available ?? 0
  );
}

export function totalsOf(summaries: readonly LineSummary[]): BudgetTotals {
  return {
    assigned: roundToHundredths(summaries.reduce((sum, line) => sum + line.assigned, 0)),
    spent: roundToHundredths(summaries.reduce((sum, line) => sum + line.spent, 0)),
    committed: roundToHundredths(summaries.reduce((sum, line) => sum + line.committed, 0)),
    available: roundToHundredths(summaries.reduce((sum, line) => sum + line.available, 0)),
  };
}

/** "AAAA-MM" de una fecha civil (la presolicitud es mensual, Est. art. 38.3). */
export function monthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

/** Un presupuesto se abre con las dos aprobaciones y al menos un rubro (Regl. art. 51 par. 1). */
export function openingBlocker(budget: {
  studentDevelopmentApprovedOn: string | null;
  vpFinanceApprovedOn: string | null;
  lines: number;
}): "T-2290" | "T-2291" | null {
  if (!budget.studentDevelopmentApprovedOn || !budget.vpFinanceApprovedOn) {
    return "T-2290";
  }
  return budget.lines === 0 ? "T-2291" : null;
}
