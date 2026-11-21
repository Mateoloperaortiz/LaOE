// Presupuesto del comité sin I/O (ADR-059, ADR-060 regla 12): disponible por rubro, totales, sanción
// por presentación tardía y la clave del mes de un gasto. Lo comprometido por las compras aprobadas sin
// pago descuenta el disponible (ADR-207).

export const BUDGET_KINDS = ["ORDINARY", "EXTRAORDINARY"] as const;

export const BUDGET_STATUSES = ["DRAFT", "OPEN", "CLOSED"] as const;

export const APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED", "RETURNED"] as const;

/** Semáforo de riesgo reputacional del aval (ADR-197 regla 2), de menos a más riesgo. */
export const RISK_LEVELS = ["GREEN", "YELLOW", "RED"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/**
 * El orden de la lista de avales (ADR-197 regla 2): primero el rojo, después el amarillo, el verde y los
 * pedidos antes del semáforo; dentro de cada nivel, el evento más cercano.
 */
export function byRisk<T extends { riskLevel: RiskLevel | null; eventOn: string }>(
  a: T,
  b: T,
): number {
  const rank = (level: RiskLevel | null) => (level ? RISK_LEVELS.indexOf(level) : -1);
  return rank(b.riskLevel) - rank(a.riskLevel) || a.eventOn.localeCompare(b.eventOn);
}

export const APPROVERS = ["STUDENT_DEVELOPMENT", "VP_FINANCE"] as const;

/** No presentar el presupuesto a tiempo sin aplazamiento descuenta el 10 % (Regl. art. 67). */
export const LATE_BUDGET_SANCTION_PERCENT = 10;

export interface LineLike {
  id: string;
  name: string;
  assigned: number;
  sortOrder: number;
}

export interface ExpenseLike {
  lineId: string;
  amount: number;
}

export interface TransferLike {
  fromLineId: string;
  toLineId: string;
  amount: number;
}

/** Lo que aparta una compra aprobada, sin pago y sin anular (ADR-207). */
export interface CommittedLike {
  lineId: string;
  amount: number;
}

export interface LineSummary {
  id: string;
  name: string;
  /** Lo asignado ya con la sanción descontada, si la hay. */
  assigned: number;
  spent: number;
  transferredIn: number;
  transferredOut: number;
  /** Lo apartado por las compras aprobadas que todavía no se pagan (ADR-207). */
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
 * Lo que apartan las compras: las aprobadas, sin pago y sin anular (ADR-207). La pendiente no aparta,
 * igual que la reasignación pendiente (ADR-199 regla 1).
 */
export function committedOf(
  rows: readonly {
    status: string;
    expenseId: string | null;
    cancellation: string | null;
    proposal: { kind: string; lineId?: string; amount?: number };
  }[],
): CommittedLike[] {
  return rows.flatMap((row) =>
    row.status === "APPROVED" &&
    row.expenseId === null &&
    row.cancellation === null &&
    row.proposal.kind === "PURCHASE" &&
    row.proposal.lineId !== undefined &&
    row.proposal.amount !== undefined
      ? [{ lineId: row.proposal.lineId, amount: row.proposal.amount }]
      : [],
  );
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Lo asignado tras la sanción por presentación tardía (Regl. art. 67), a dos decimales. */
export function sanctioned(assigned: number, percent: number): number {
  return round2(assigned * (1 - Math.min(Math.max(percent, 0), 100) / 100));
}

/**
 * Disponible = asignado + traslados recibidos − traslados salientes − gastos − comprometido (ADR-059
 * regla 3, con lo comprometido de ADR-207). Una solicitud pendiente no aparta nada.
 */
export function summarizeLines(
  lines: readonly LineLike[],
  expenses: readonly ExpenseLike[],
  transfers: readonly TransferLike[],
  sanctionPercent = 0,
  committed: readonly CommittedLike[] = [],
): LineSummary[] {
  return [...lines]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "es"))
    .map((line) => {
      const assigned = sanctioned(line.assigned, sanctionPercent);
      const spent = round2(
        expenses.filter((item) => item.lineId === line.id).reduce((sum, i) => sum + i.amount, 0),
      );
      const transferredIn = round2(
        transfers.filter((item) => item.toLineId === line.id).reduce((sum, i) => sum + i.amount, 0),
      );
      const transferredOut = round2(
        transfers
          .filter((item) => item.fromLineId === line.id)
          .reduce((sum, i) => sum + i.amount, 0),
      );
      const reserved = round2(
        committed.filter((item) => item.lineId === line.id).reduce((sum, i) => sum + i.amount, 0),
      );
      return {
        id: line.id,
        name: line.name,
        assigned,
        spent,
        transferredIn,
        transferredOut,
        committed: reserved,
        available: round2(assigned + transferredIn - transferredOut - spent - reserved),
      };
    });
}

export function availableOf(
  lineId: string,
  lines: readonly LineLike[],
  expenses: readonly ExpenseLike[],
  transfers: readonly TransferLike[],
  sanctionPercent = 0,
  committed: readonly CommittedLike[] = [],
): number {
  return (
    summarizeLines(lines, expenses, transfers, sanctionPercent, committed).find(
      (l) => l.id === lineId,
    )?.available ?? 0
  );
}

export function totalsOf(summaries: readonly LineSummary[]): BudgetTotals {
  return {
    assigned: round2(summaries.reduce((sum, line) => sum + line.assigned, 0)),
    spent: round2(summaries.reduce((sum, line) => sum + line.spent, 0)),
    committed: round2(summaries.reduce((sum, line) => sum + line.committed, 0)),
    available: round2(summaries.reduce((sum, line) => sum + line.available, 0)),
  };
}

/** "AAAA-MM" de una fecha civil (la presolicitud es mensual, Est. art. 38.3). */
export function monthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

/** Un presupuesto se abre con las dos aprobaciones y al menos un rubro (Regl. art. 51 par. 1). */
export function canOpen(budget: {
  studentDevelopmentApprovedOn: string | null;
  vpFinanceApprovedOn: string | null;
  lines: number;
}): "T-2290" | "T-2291" | null {
  if (!budget.studentDevelopmentApprovedOn || !budget.vpFinanceApprovedOn) {
    return "T-2290";
  }
  return budget.lines === 0 ? "T-2291" : null;
}
