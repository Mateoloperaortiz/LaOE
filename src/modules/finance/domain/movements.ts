import { createId } from "@paralleldrive/cuid2";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireRow, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { t } from "@/shared/copy";
import { formatDay, todayKey } from "@/shared/lib/dates";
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
import { availableOf, type BudgetMovements, committedOf, monthKey } from "./budget-pure";
import { eventFitsBudget } from "./event-approvals";

// Movimientos del Financiero sobre un presupuesto abierto (ADR-059, ADR-060). Nada se edita ni se
// borra: un error se corrige con un movimiento contrario, con motivo.

type Budget = typeof committeeBudget.$inferSelect;

/** Un monto en pesos, con centavos; el tope es el de `numeric(12,2)`. */
export const amountInput = z.coerce.number().positive().max(9_999_999_999.99).multipleOf(0.01);

export const prerequestInputSchema = z.object({
  budgetId: z.string().trim().min(1),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  submittedOn: z.iso.date().optional(),
  notes: z.string().trim().max(1000).default(""),
});

export const purchaseRequestSchema = z.object({
  requestId: z.cuid2().length(24).default(createId),
  budgetId: z.string().trim().min(1),
  lineId: z.string().trim().min(1),
  plannedOn: z.iso.date(),
  amount: amountInput,
  description: z.string().trim().min(2).max(500),
  supplier: z.string().trim().max(200).default(""),
  approvalId: z.string().trim().min(1).optional(),
});

export const transferInputSchema = z.object({
  budgetId: z.string().trim().min(1),
  fromLineId: z.string().trim().min(1),
  toLineId: z.string().trim().min(1),
  amount: amountInput,
  reason: z.string().trim().min(2).max(500),
  approvalId: z.string().trim().min(1).optional(),
});

export type TransferInput = z.input<typeof transferInputSchema>;

/** Desde dónde se registra un movimiento: la página de finanzas de un comité (ADR-122). */
export interface MovementScope {
  committeeId: string;
}

/**
 * El presupuesto abierto del comité de la página, tomado. El alcance es obligatorio y va en la
 * consulta: el presupuesto de otro comité responde como uno que no existe, y no se toma.
 */
async function openBudgetOf(ctx: CommandContext, budgetId: string, scope: MovementScope) {
  const budget = await lockCommitteeBudget(ctx, budgetId, scope);
  assertOpen(budget);
  return budget;
}

function assertOpen(budget: Budget) {
  if (budget.status !== "OPEN") throw new DomainError(t("T-2204", { año: budget.year }));
}

/** El aval debe estar aprobado y ser del comité del presupuesto (Regl. art. 36 par. 1). */
async function approvedEventApproval(ctx: CommandContext, approvalId: string, budget: Budget) {
  const [row] = await ctx.tx
    .select()
    .from(eventApproval)
    .where(eq(eventApproval.id, approvalId))
    .limit(1);
  if (
    !row ||
    row.status !== "APPROVED" ||
    row.committeeId !== budget.committeeId ||
    !eventFitsBudget(row, budget)
  ) {
    throw new DomainError(t("T-2294"), "approvalId");
  }
  return row;
}

/**
 * Rubros, gastos, traslados y lo comprometido por las compras aprobadas sin pago. `paying` es la
 * compra cuyo pago se registra: lo que ella apartó no cuenta contra su propio pago.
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

function assertAvailable(
  budget: Budget,
  line: { id: string; name: string },
  amount: number,
  movements: BudgetMovements,
): void {
  const available = availableOf(line.id, movements, budget.sanctionPercent);
  if (amount > available) {
    throw new DomainError(
      t("T-2196", { rubro: line.name, monto: formatExactMoney(available) }),
      "amount",
    );
  }
}

/** Presolicitud del mes (Est. art. 38.3 y par. 1): una por mes y presupuesto; sin ella no hay gasto. */
export function submitPrerequestAs(
  actor: Actor,
  raw: z.input<typeof prerequestInputSchema>,
  scope: MovementScope,
): Promise<{ id: string }> {
  return runCommand(actor, async (ctx) => {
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
    const row = await writtenRow(
      ctx.tx.insert(budgetPrerequest).values(values).returning({ id: budgetPrerequest.id }),
    );
    await ctx.audit({
      action: "budget.prerequest",
      entityType: "committee_budget",
      entityId: budget.id,
      after: values,
    });
    return row;
  });
}

/** Con el presupuesto ya tomado. `on` es la fecha de la solicitud o la del pago de `paying`. */
export async function validatePurchase(
  ctx: CommandContext,
  budget: Budget,
  input: Omit<z.output<typeof purchaseRequestSchema>, "requestId" | "budgetId">,
  on = input.plannedOn,
  paying?: string,
) {
  assertOpen(budget);
  const month = monthKey(on);
  if (Number(on.slice(0, 4)) !== budget.year) {
    throw new DomainError(t("T-2329", { año: budget.year }));
  }
  await requireRow(
    ctx.tx
      .select({ id: budgetPrerequest.id })
      .from(budgetPrerequest)
      .where(and(eq(budgetPrerequest.budgetId, budget.id), eq(budgetPrerequest.month, month)))
      .limit(1),
    t("T-2292", { mes: month }),
  );
  const movements = await movementsOf(ctx, budget.id, paying);
  const line = movements.lines.find((item) => item.id === input.lineId);
  if (!line) {
    throw new DomainError(t("T-032"), "lineId");
  }
  assertAvailable(budget, line, input.amount, movements);
  const event = input.approvalId
    ? await approvedEventApproval(ctx, input.approvalId, budget)
    : null;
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
  const movements = await movementsOf(ctx, budget.id);
  const from = movements.lines.find((item) => item.id === input.fromLineId);
  const to = movements.lines.find((item) => item.id === input.toLineId);
  if (!from || !to) {
    throw new DomainError(t("T-032"), "fromLineId");
  }
  assertAvailable(budget, from, input.amount, movements);
  if (!input.approvalId) {
    throw new DomainError(t("T-2294"), "approvalId");
  }
  const event = await approvedEventApproval(ctx, input.approvalId, budget);
  if (event.eventOn <= todayKey(now)) {
    throw new DomainError(t("T-2295", { fecha: formatDay(event.eventOn) }), "approvalId");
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
      approvalId: event.id,
      eventTitle: event.title,
      eventOn: event.eventOn,
    },
  };
}
