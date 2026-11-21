import { createId } from "@paralleldrive/cuid2";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { formatExactMoney } from "@/shared/lib/money";
import {
  budgetApproval,
  budgetExpense,
  budgetLine,
  budgetPrerequest,
  budgetTransfer,
  type committeeBudget,
  eventApproval,
} from "../schema";
import { lockCommitteeBudget } from "./budget-lock";
import { availableOf, committedOf, monthKey } from "./budget-pure";

// Movimientos del Financiero (ADR-059 regla 3; ADR-060 regla 12): presolicitud mensual, gasto y
// traslado sobre un presupuesto abierto, sin superar el disponible, ligados al aval del evento cuando
// lo hay. Nada se edita ni se borra: un error se corrige con un movimiento contrario, con motivo. El
// disponible descuenta lo que apartan las compras aprobadas sin pago (ADR-207).

const money = z.coerce.number().positive().max(1_000_000_000_000);

export const prerequestInputSchema = z.object({
  budgetId: z.string().trim().min(1),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  submittedOn: z.iso.date().optional(),
  notes: z.string().trim().max(1000).default(""),
});

export type PrerequestInput = z.input<typeof prerequestInputSchema>;

export const purchaseRequestSchema = z.object({
  requestId: z.cuid2().length(24).default(createId),
  budgetId: z.string().trim().min(1),
  lineId: z.string().trim().min(1),
  plannedOn: z.iso.date(),
  amount: money.max(9_999_999_999.99).multipleOf(0.01),
  description: z.string().trim().min(2).max(500),
  supplier: z.string().trim().max(200).default(""),
  approvalId: z.string().trim().min(1).optional(),
});

export const transferInputSchema = z.object({
  budgetId: z.string().trim().min(1),
  fromLineId: z.string().trim().min(1),
  toLineId: z.string().trim().min(1),
  amount: money.max(9_999_999_999.99).multipleOf(0.01),
  reason: z.string().trim().min(2).max(500),
  approvalId: z.string().trim().min(1).optional(),
});

export type TransferInput = z.input<typeof transferInputSchema>;

/** Desde dónde se registra un movimiento: la página de finanzas de un comité (ADR-122 regla 1). */
export interface MovementScope {
  committeeId: string;
}

/**
 * El presupuesto abierto del comité de la página, tomado. El alcance es obligatorio (ADR-122
 * regla 1) y va en la consulta: el presupuesto de otro comité responde como uno que no existe, y no
 * se toma.
 */
async function openBudgetOf(ctx: CommandContext, budgetId: string, scope: MovementScope) {
  const budget = await lockCommitteeBudget(ctx, budgetId, scope);
  assertOpen(budget);
  return budget;
}

function assertOpen(budget: typeof committeeBudget.$inferSelect) {
  if (budget.status !== "OPEN") throw new DomainError(t("T-2204", { año: budget.year }));
}

/** El aval debe estar aprobado y ser del comité del presupuesto (Regl. art. 36 par. 1). */
async function approvedApproval(
  ctx: CommandContext,
  approvalId: string,
  budget: typeof committeeBudget.$inferSelect,
) {
  const [row] = await ctx.tx
    .select()
    .from(eventApproval)
    .where(eq(eventApproval.id, approvalId))
    .limit(1);
  if (
    !row ||
    row.status !== "APPROVED" ||
    row.committeeId !== budget.committeeId ||
    (row.budgetId !== null && row.budgetId !== budget.id) ||
    Number(row.eventOn.slice(0, 4)) !== budget.year
  ) {
    throw new DomainError(t("T-2294"), "approvalId");
  }
  return row;
}

/**
 * Rubros, gastos, traslados y lo comprometido por las compras aprobadas sin pago (ADR-207). `paying` es
 * la compra cuyo pago se registra: lo que ella apartó no cuenta contra su propio pago.
 */
async function movementsOf(ctx: CommandContext, budgetId: string, paying?: string) {
  const lines = await ctx.tx.select().from(budgetLine).where(eq(budgetLine.budgetId, budgetId));
  const expenses = await ctx.tx
    .select()
    .from(budgetExpense)
    .where(eq(budgetExpense.budgetId, budgetId));
  const transfers = await ctx.tx
    .select()
    .from(budgetTransfer)
    .where(eq(budgetTransfer.budgetId, budgetId));
  const approved = await ctx.tx
    .select()
    .from(budgetApproval)
    .where(
      and(
        eq(budgetApproval.budgetId, budgetId),
        eq(budgetApproval.status, "APPROVED"),
        isNull(budgetApproval.expenseId),
        isNull(budgetApproval.cancellation),
      ),
    );
  const committed = committedOf(approved.filter((row) => row.id !== paying));
  return { lines, expenses, transfers, committed };
}

/** Presolicitud del mes (Est. art. 38.3 y par. 1): una por mes y presupuesto; sin ella no hay gasto. */
export async function submitPrerequest(
  ctx: CommandContext,
  raw: PrerequestInput,
  scope: MovementScope,
): Promise<{ id: string }> {
  const input = prerequestInputSchema.parse(raw);
  const budget = await openBudgetOf(ctx, input.budgetId, scope);
  if (Number(input.month.slice(0, 4)) !== budget.year) {
    throw new DomainError(t("T-2329", { año: budget.year }), "month");
  }
  const [existing] = await ctx.tx
    .select({ id: budgetPrerequest.id })
    .from(budgetPrerequest)
    .where(
      and(eq(budgetPrerequest.budgetId, input.budgetId), eq(budgetPrerequest.month, input.month)),
    )
    .limit(1);
  if (existing) {
    throw new DomainError(t("T-2297", { mes: input.month }), "month");
  }
  const values = {
    budgetId: budget.id,
    month: input.month,
    submittedOn: input.submittedOn ?? todayKey(),
    submittedById: ctx.actor.personId,
    notes: input.notes,
  };
  const [row] = await ctx.tx
    .insert(budgetPrerequest)
    .values(values)
    .returning({ id: budgetPrerequest.id });
  if (!row) {
    throw new Error("No se pudo registrar la presolicitud");
  }
  await ctx.audit({
    action: "budget.prerequest",
    entityType: "committee_budget",
    entityId: budget.id,
    after: values,
  });
  return row;
}

/**
 * El presupuesto está tomado. La fecha corresponde a la solicitud o al pago efectivo. El disponible ya
 * descuenta lo comprometido (ADR-207); al registrar el pago, `paying` es la compra que se paga y lo
 * que ella apartó no cuenta contra ella.
 */
export async function validatePurchase(
  ctx: CommandContext,
  budget: typeof committeeBudget.$inferSelect,
  input: Omit<z.output<typeof purchaseRequestSchema>, "requestId" | "budgetId">,
  on = input.plannedOn,
  paying?: string,
) {
  assertOpen(budget);
  const month = monthKey(on);
  if (Number(on.slice(0, 4)) !== budget.year) {
    throw new DomainError(t("T-2329", { año: budget.year }));
  }
  const [prerequest] = await ctx.tx
    .select({ id: budgetPrerequest.id })
    .from(budgetPrerequest)
    .where(and(eq(budgetPrerequest.budgetId, budget.id), eq(budgetPrerequest.month, month)))
    .limit(1);
  if (!prerequest) {
    throw new DomainError(t("T-2292", { mes: month }));
  }
  const { lines, expenses, transfers, committed } = await movementsOf(ctx, budget.id, paying);
  const line = lines.find((item) => item.id === input.lineId);
  if (!line) {
    throw new DomainError(t("T-032"), "lineId");
  }
  const available = availableOf(
    line.id,
    lines,
    expenses,
    transfers,
    budget.sanctionPercent,
    committed,
  );
  if (input.amount > available) {
    throw new DomainError(
      t("T-2196", { rubro: line.name, monto: formatExactMoney(available) }),
      "amount",
    );
  }
  const event = input.approvalId ? await approvedApproval(ctx, input.approvalId, budget) : null;
  if (event && (!event.decidedAt || todayKey(event.decidedAt) > on)) {
    throw new DomainError(t("T-2330"), "approvalId");
  }
  return {
    kind: "PURCHASE" as const,
    lineId: line.id,
    lineName: line.name,
    plannedOn: input.plannedOn,
    amount: input.amount,
    description: input.description,
    supplier: input.supplier,
    ...(event && { approvalId: event.id, eventTitle: event.title }),
  };
}

export async function validateTransfer(
  ctx: CommandContext,
  raw: TransferInput,
  scope: MovementScope,
  now: Date,
) {
  const input = transferInputSchema.parse(raw);
  if (input.fromLineId === input.toLineId) {
    throw new DomainError(t("T-2293"), "toLineId");
  }
  const budget = await openBudgetOf(ctx, input.budgetId, scope);
  const { lines, expenses, transfers, committed } = await movementsOf(ctx, budget.id);
  const from = lines.find((item) => item.id === input.fromLineId);
  const to = lines.find((item) => item.id === input.toLineId);
  if (!from || !to) {
    throw new DomainError(t("T-032"), "fromLineId");
  }
  const available = availableOf(
    from.id,
    lines,
    expenses,
    transfers,
    budget.sanctionPercent,
    committed,
  );
  if (input.amount > available) {
    throw new DomainError(
      t("T-2196", { rubro: from.name, monto: formatExactMoney(available) }),
      "amount",
    );
  }
  if (!input.approvalId) {
    throw new DomainError(t("T-2294"), "approvalId");
  }
  const approval = await approvedApproval(ctx, input.approvalId, budget);
  if (approval.eventOn <= todayKey(now)) {
    throw new DomainError(
      t("T-2295", { fecha: formatDate(new Date(`${approval.eventOn}T12:00:00Z`)) }),
      "approvalId",
    );
  }
  return {
    budget,
    proposal: {
      kind: "TRANSFER" as const,
      fromLineId: from.id,
      fromName: from.name,
      toLineId: to.id,
      toName: to.name,
      amount: input.amount,
      reason: input.reason,
      approvalId: approval.id,
      eventTitle: approval.title,
      eventOn: approval.eventOn,
    },
  };
}
