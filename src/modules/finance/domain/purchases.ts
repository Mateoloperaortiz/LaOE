import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import {
  listCommitteesByIds,
  notifyApproval,
  requireApprovalAuthority,
  seatDeciders,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { budgetApproval, budgetApprovalCancellation, budgetExpense } from "../schema";
import { proposalTitle, submitFinancialApproval } from "./budget-approvals";
import { lockBudget, lockCommitteeBudget } from "./budget-lock";
import { type MovementScope, purchaseRequestSchema, validatePurchase } from "./movements";

// Compras (ADR-200, enmendada por ADR-207): el comité pide el aval de cada compra, la VP Financiera lo
// decide y el comité registra el pago. La compra aprobada aparta su saldo hasta el pago, y se puede
// anular: el comité retira la pendiente o desiste de la aprobada sin pago, y quien decide por la VP
// la anula. Una compra pagada no se anula.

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
      const p = existing.proposal;
      if (
        existing.budgetId !== budget.id ||
        existing.committeeId !== budget.committeeId ||
        existing.requestedById !== actor.personId ||
        p.kind !== "PURCHASE" ||
        p.lineId !== input.lineId ||
        p.plannedOn !== input.plannedOn ||
        p.amount !== input.amount ||
        p.supplier !== input.supplier ||
        p.description !== input.description ||
        p.approvalId !== input.approvalId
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
    const [row] = await ctx.tx
      .select()
      .from(budgetApproval)
      .where(
        and(
          eq(budgetApproval.id, input.purchaseId),
          eq(budgetApproval.budgetId, budget.id),
          eq(budgetApproval.committeeId, budget.committeeId),
        ),
      );
    if (!row || row.proposal.kind !== "PURCHASE") throw new DomainError(t("T-032"));
    if (row.cancellation) throw new DomainError(tList("T-5214")[3]);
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
    const p = row.proposal;
    // Lo que apartó esta compra no cuenta contra su propio pago (ADR-207).
    await validatePurchase(ctx, budget, p, input.paidOn, row.id);
    const values = {
      budgetId: budget.id,
      lineId: p.lineId,
      approvalId: p.approvalId ?? null,
      spentOn: input.paidOn,
      amount: p.amount,
      description: p.description,
      supplier: p.supplier,
      registeredById: actor.personId,
    };
    const [expense] = await ctx.tx
      .insert(budgetExpense)
      .values(values)
      .returning({ id: budgetExpense.id });
    if (!expense) throw new Error("No se pudo registrar el pago de la compra");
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

type Cancellation = NonNullable<(typeof budgetApproval.$inferSelect)["cancellation"]>;
type Purchase = typeof budgetApproval.$inferSelect;

function readNote(note: string): string {
  if (note.length < 2) throw new DomainError(tList("T-5214")[1], "note");
  return note;
}

/**
 * Deja la anulación aparte de la decisión, en la auditoría, y avisa a la otra parte: a quien decide por
 * la VP si el comité retira o desiste, y a quien pidió la compra si la anula quien decide.
 */
async function cancelPurchase(
  ctx: CommandContext,
  row: Purchase,
  change: { kind: Cancellation; as: "HOLDER" | "PRESIDENCY" | null; note: string; now: Date },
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
    const [committee] = await listCommitteesByIds([row.committeeId]);
    await notifyApproval(ctx, [row.requestedById], {
      title: revoked,
      body,
      url: committee ? `/admin/comites/${committee.slug}?area=finanzas` : "/admin",
      dedupeKey: `compra-anulada:${row.id}`,
    });
    return;
  }
  const term = await getCurrentTerm(change.now, ctx.tx);
  if (!term) return;
  await notifyApproval(ctx, await seatDeciders("VP_FINANCE", term.id, ctx.tx), {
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
  const [row] = await ctx.tx
    .select()
    .from(budgetApproval)
    .where(
      and(
        eq(budgetApproval.id, input.purchaseId),
        eq(budgetApproval.budgetId, budget.id),
        eq(budgetApproval.committeeId, budget.committeeId),
      ),
    )
    .for("update");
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
    const [stale, , alreadyPaid] = tList("T-5214");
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
    await cancelPurchase(ctx, row, { kind, as: null, note, now });
  });
}

/**
 * El comité, con su capacidad de Finanzas, retira la solicitud de compra pendiente, con motivo: sale de
 * la Mesa y ya no se decide (ADR-207). Repetirlo no cambia nada.
 */
export function withdrawPurchaseAs(
  actor: Actor,
  raw: z.input<typeof purchaseCancellationSchema>,
  scope: MovementScope,
  now = new Date(),
) {
  return cancelAsCommittee(actor, raw, scope, "WITHDRAWN", now);
}

/**
 * El comité desiste de una compra aprobada sin pago, con motivo: lo que apartaba vuelve al rubro y la
 * decisión de la VP se conserva (ADR-207). Repetirlo no cambia nada.
 */
export function desistPurchaseAs(
  actor: Actor,
  raw: z.input<typeof purchaseCancellationSchema>,
  scope: MovementScope,
  now = new Date(),
) {
  return cancelAsCommittee(actor, raw, scope, "CANCELLED", now);
}

/**
 * Quien decide por la VP Financiera (la titular o la Presidencia supliendo, ADR-195 regla 2) anula una
 * compra aprobada sin pago, con motivo. ADMIN no decide por la junta. Repetirla con el mismo motivo no
 * cambia nada (ADR-207).
 */
export function revokePurchaseAs(
  actor: Actor,
  id: string,
  raw: { note: string },
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const [stale, , alreadyPaid] = tList("T-5214");
    const note = readNote(z.string().trim().max(500).parse(raw.note));
    const as = await requireApprovalAuthority(ctx, "VP_FINANCE", now);
    const [hint] = await ctx.tx
      .select({ budgetId: budgetApproval.budgetId })
      .from(budgetApproval)
      .where(eq(budgetApproval.id, id));
    if (!hint) throw new DomainError(t("T-032"));
    await lockBudget(ctx, hint.budgetId);
    const [row] = await ctx.tx
      .select()
      .from(budgetApproval)
      .where(eq(budgetApproval.id, id))
      .for("update");
    if (!row || row.proposal.kind !== "PURCHASE") throw new DomainError(t("T-032"));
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
    await cancelPurchase(ctx, row, { kind: "REVOKED", as, note, now });
  });
}
