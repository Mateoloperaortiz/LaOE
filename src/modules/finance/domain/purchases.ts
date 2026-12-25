import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import {
  notifyApproval,
  notifySeat,
  requireApprovalAuthority,
  type SeatAuthority,
} from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { budgetApproval, budgetApprovalCancellation, budgetExpense } from "../schema";
import { lockFinancialApproval, proposalTitle, submitFinancialApproval } from "./budget-approvals";
import { lockCommitteeBudget } from "./budget-lock";
import { committeeFinanceUrl } from "./committees";
import { type MovementScope, purchaseRequestSchema, validatePurchase } from "./movements";

// Compras (ADR-200, ADR-207): el comité pide el aval, la VP Financiera lo decide y el comité registra
// el pago. La aprobada aparta su saldo hasta el pago; mientras no se pague, se puede anular.

type Approval = typeof budgetApproval.$inferSelect;

/** Por qué no se anula o no se paga una compra. */
const [stale, noteRequired, alreadyPaid, purchaseCancelled] = tList("T-5214");

const PURCHASE_FIELDS = [
  "lineId",
  "plannedOn",
  "amount",
  "supplier",
  "description",
  "approvalId",
] as const;

function samePurchase(
  p: Approval["proposal"],
  input: z.output<typeof purchaseRequestSchema>,
): boolean {
  return p.kind === "PURCHASE" && PURCHASE_FIELDS.every((field) => p[field] === input[field]);
}

export function requestPurchaseAs(
  actor: Actor,
  raw: z.input<typeof purchaseRequestSchema>,
  scope: MovementScope,
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const input = purchaseRequestSchema.parse(raw);
    const budget = await lockCommitteeBudget(ctx, input.budgetId, scope);
    // El mismo envío conserva su aval incluso después del pago. Dos compras iguales tienen ids propios.
    const [existing] = await ctx.tx
      .select()
      .from(budgetApproval)
      .where(eq(budgetApproval.id, input.requestId));
    if (existing) {
      if (
        existing.budgetId !== budget.id ||
        existing.committeeId !== budget.committeeId ||
        existing.requestedById !== actor.personId ||
        !samePurchase(existing.proposal, input)
      )
        throw new DomainError(t("T-5169"));
      return { id: existing.id };
    }
    const proposal = await validatePurchase(ctx, budget, input);
    return submitFinancialApproval(ctx, budget, proposal, now, input.requestId);
  });
}

export const purchasePaymentSchema = z.object({
  budgetId: z.string().min(1),
  purchaseId: z.cuid2(),
  paidOn: z.iso.date(),
});

/** La compra de un presupuesto ya tomado, solo si es de su comité. */
function purchaseOf(
  ctx: CommandContext,
  budget: { id: string; committeeId: string },
  purchaseId: string,
) {
  return ctx.tx
    .select()
    .from(budgetApproval)
    .where(
      and(
        eq(budgetApproval.id, purchaseId),
        eq(budgetApproval.budgetId, budget.id),
        eq(budgetApproval.committeeId, budget.committeeId),
      ),
    );
}

/** El comité registra el pago efectivo con los datos que aprobó la VP. */
export function recordPurchasePaymentAs(
  actor: Actor,
  raw: z.input<typeof purchasePaymentSchema>,
  scope: MovementScope,
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const input = purchasePaymentSchema.parse(raw);
    const budget = await lockCommitteeBudget(ctx, input.budgetId, scope);
    const [row] = await purchaseOf(ctx, budget, input.purchaseId);
    if (!row || row.proposal.kind !== "PURCHASE") throw new DomainError(t("T-032"));
    if (row.cancellation) throw new DomainError(purchaseCancelled);
    if (row.status !== "APPROVED" || !row.decidedAt) throw new DomainError(t("T-5167"));
    if (row.expenseId) {
      const [paid] = await ctx.tx
        .select({ id: budgetExpense.id, spentOn: budgetExpense.spentOn })
        .from(budgetExpense)
        .where(eq(budgetExpense.id, row.expenseId));
      if (paid?.spentOn === input.paidOn) return { id: paid.id };
      throw new DomainError(t("T-5170"));
    }
    if (input.paidOn < todayKey(row.decidedAt) || input.paidOn > todayKey(now))
      throw new DomainError(t("T-5168"), "paidOn");
    const proposal = row.proposal;
    // Lo que apartó esta compra no cuenta contra su propio pago.
    await validatePurchase(ctx, budget, proposal, input.paidOn, row.id);
    const values = {
      budgetId: budget.id,
      lineId: proposal.lineId,
      approvalId: proposal.approvalId ?? null,
      spentOn: input.paidOn,
      amount: proposal.amount,
      description: proposal.description,
      supplier: proposal.supplier,
      registeredById: actor.personId,
    };
    const expense = await writtenRow(
      ctx.tx.insert(budgetExpense).values(values).returning({ id: budgetExpense.id }),
    );
    await ctx.tx
      .update(budgetApproval)
      .set({ expenseId: expense.id })
      .where(eq(budgetApproval.id, row.id));
    await ctx.audit({
      action: "budget.expense",
      entityType: "committee_budget",
      entityId: budget.id,
      after: { ...values, expenseId: expense.id, approvalRequestId: row.id },
    });
    return expense;
  });
}

/** Cómo se anuló una compra, en el orden de su etiqueta (T-5211). */
export const BUDGET_APPROVAL_CANCELLATIONS = budgetApprovalCancellation.enumValues;

export const purchaseCancellationSchema = z.object({
  budgetId: z.string().min(1),
  purchaseId: z.cuid2(),
  note: z.string().trim().max(500).default(""),
});

function readNote(note: string): string {
  if (note.length < 2) throw new DomainError(noteRequired, "note");
  return note;
}

/**
 * Deja la anulación aparte de la decisión, en la auditoría, y avisa a la otra parte: a quien decide por
 * la VP si el comité retira o desiste, y a quien pidió la compra si la anula quien decide.
 */
async function recordCancellation(
  ctx: CommandContext,
  row: Approval,
  change: {
    kind: NonNullable<Approval["cancellation"]>;
    as: SeatAuthority | null;
    note: string;
    now: Date;
  },
) {
  const after = {
    cancellation: change.kind,
    cancelledById: ctx.actor.personId,
    cancelledAs: change.as,
    cancelledAt: change.now,
    cancellationNote: change.note,
  };
  await ctx.tx.update(budgetApproval).set(after).where(eq(budgetApproval.id, row.id));
  await ctx.audit({
    action: "budget-approval.cancelled",
    entityType: "budget_approval",
    entityId: row.id,
    before: { status: row.status },
    after,
  });
  const [withdrawn, cancelled, revoked] = tList("T-5213");
  const body = `${proposalTitle(row.proposal)} · ${change.note}`;
  if (change.kind === "REVOKED") {
    if (!row.requestedById) return;
    const url = await committeeFinanceUrl(row.committeeId);
    await notifyApproval(ctx, [row.requestedById], {
      title: revoked,
      body,
      url,
      dedupeKey: `compra-anulada:${row.id}`,
    });
    return;
  }
  await notifySeat(ctx, "VP_FINANCE", change.now, {
    title: change.kind === "WITHDRAWN" ? withdrawn : cancelled,
    body,
    url: "/admin/avales",
    dedupeKey: `compra-anulada:${row.id}`,
  });
}

/** La compra del comité de la página, tomada después del presupuesto, en el orden de la decisión. */
async function committeePurchase(
  ctx: CommandContext,
  input: z.output<typeof purchaseCancellationSchema>,
  scope: MovementScope,
) {
  const budget = await lockCommitteeBudget(ctx, input.budgetId, scope);
  const [row] = await purchaseOf(ctx, budget, input.purchaseId).for("update");
  if (!row || row.proposal.kind !== "PURCHASE") throw new DomainError(t("T-032"));
  return row;
}

function cancelAsCommittee(
  actor: Actor,
  raw: z.input<typeof purchaseCancellationSchema>,
  scope: MovementScope,
  kind: "WITHDRAWN" | "CANCELLED",
  now: Date,
) {
  return runCommand(actor, async (ctx) => {
    const input = purchaseCancellationSchema.parse(raw);
    const note = readNote(input.note);
    const row = await committeePurchase(ctx, input, scope);
    if (row.cancellation) {
      if (row.cancellation === kind) return;
      throw new DomainError(stale);
    }
    if (row.expenseId) throw new DomainError(alreadyPaid);
    if (row.status !== (kind === "WITHDRAWN" ? "PENDING" : "APPROVED"))
      throw new DomainError(stale);
    await recordCancellation(ctx, row, { kind, as: null, note, now });
  });
}

/** El comité retira la solicitud pendiente, que ya no se decide. Repetirlo no cambia nada. */
export function withdrawPurchaseAs(
  actor: Actor,
  raw: z.input<typeof purchaseCancellationSchema>,
  scope: MovementScope,
  now = new Date(),
) {
  return cancelAsCommittee(actor, raw, scope, "WITHDRAWN", now);
}

/** El comité desiste de una aprobada sin pago y su saldo vuelve al rubro. Repetirlo no cambia nada. */
export function cancelPurchaseAs(
  actor: Actor,
  raw: z.input<typeof purchaseCancellationSchema>,
  scope: MovementScope,
  now = new Date(),
) {
  return cancelAsCommittee(actor, raw, scope, "CANCELLED", now);
}

/**
 * Quien decide por la VP Financiera, y no ADMIN (ADR-195), anula una aprobada sin pago. Repetirla con
 * el mismo motivo no cambia nada.
 */
export function revokePurchaseAs(
  actor: Actor,
  id: string,
  raw: { note: string },
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const note = readNote(z.string().trim().max(500).parse(raw.note));
    const as = await requireApprovalAuthority(ctx, "VP_FINANCE", now);
    const { row } = await lockFinancialApproval(ctx, id);
    if (row.proposal.kind !== "PURCHASE") throw new DomainError(t("T-032"));
    if (row.cancellation) {
      if (
        row.cancellation === "REVOKED" &&
        row.cancelledById === actor.personId &&
        row.cancellationNote === note
      )
        return;
      throw new DomainError(stale);
    }
    if (row.expenseId) throw new DomainError(alreadyPaid);
    if (row.status !== "APPROVED") throw new DomainError(stale);
    await recordCancellation(ctx, row, { kind: "REVOKED", as, note, now });
  });
}
