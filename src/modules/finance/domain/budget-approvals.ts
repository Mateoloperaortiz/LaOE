import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import {
  type BoardDecision,
  boardApprovalLabel,
  getPeopleByIds,
  listCommitteesByIds,
  notifyApproval,
  readBoardDecision,
  requireApprovalAuthority,
  seatDeciders,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { formatExactMoney } from "@/shared/lib/money";
import {
  type BudgetProposal,
  budgetApproval,
  budgetLine,
  budgetTransfer,
  committeeBudget,
} from "../schema";
import { lockBudget, lockCommitteeBudget } from "./budget-lock";
import { committeeFinanceUrl } from "./committees";
import {
  type MovementScope,
  type TransferInput,
  validatePurchase,
  validateTransfer,
} from "./movements";

type Budget = typeof committeeBudget.$inferSelect;
type Approval = typeof budgetApproval.$inferSelect;
type TransferProposal = Extract<BudgetProposal, { kind: "TRANSFER" }>;

/** Una solicitud de aval financiero con los nombres que lleva su expediente (ADR-195, ADR-207). */
export type FinancialApproval = Approval & {
  decidedByName: string | undefined;
  cancelledByName: string | undefined;
};

type BudgetDraftProposal = Extract<BudgetProposal, { kind: "EXTRAORDINARY" | "ORDINARY" }>;

/** El aval de un presupuesto en borrador, ordinario (ADR-208) o extraordinario (ADR-199). */
function isBudgetDraftProposal(p: BudgetProposal): p is BudgetDraftProposal {
  return p.kind === "EXTRAORDINARY" || p.kind === "ORDINARY";
}

export function proposalTitle(p: BudgetProposal) {
  switch (p.kind) {
    case "PURCHASE":
      return `${p.description} · ${formatExactMoney(p.amount)}`;
    case "TRANSFER":
      return `${p.fromName} → ${p.toName} · ${formatExactMoney(p.amount)}`;
    case "ORDINARY":
      return t("T-5216", { año: p.year });
    case "EXTRAORDINARY":
      return p.title;
  }
}

async function withCommitteeNames(rows: Approval[]) {
  const refs = await listCommitteesByIds([...new Set(rows.map((r) => r.committeeId))]);
  const names = new Map(refs.map((r) => [r.id, r.name]));
  return rows.map((r) => ({ ...r, committeeName: names.get(r.committeeId) ?? "" }));
}

/** Lo que espera la decisión de la VP. Una compra retirada por el comité ya no. */
export async function pendingFinancialApprovals() {
  const rows = await getDb()
    .select()
    .from(budgetApproval)
    .where(and(eq(budgetApproval.status, "PENDING"), isNull(budgetApproval.cancellation)))
    .orderBy(asc(budgetApproval.requestedAt), asc(budgetApproval.id));
  return withCommitteeNames(rows);
}

/** Las compras aprobadas que siguen apartando saldo: sin pago y sin anular. */
export async function unpaidPurchases() {
  const rows = await getDb()
    .select()
    .from(budgetApproval)
    .where(
      and(
        eq(budgetApproval.status, "APPROVED"),
        sql`${budgetApproval.proposal}->>'kind' = 'PURCHASE'`,
        isNull(budgetApproval.expenseId),
        isNull(budgetApproval.cancellation),
      ),
    )
    .orderBy(desc(budgetApproval.decidedAt), asc(budgetApproval.id));
  return withCommitteeNames(rows);
}

export async function budgetApprovalHistory(
  budgetId: string,
  committeeId: string,
): Promise<FinancialApproval[]> {
  const rows = await getDb()
    .select()
    .from(budgetApproval)
    .where(and(eq(budgetApproval.budgetId, budgetId), eq(budgetApproval.committeeId, committeeId)))
    .orderBy(desc(budgetApproval.requestedAt));
  const people = await getPeopleByIds([
    ...new Set(
      rows.flatMap((row) =>
        [row.decidedById, row.cancelledById].filter((id): id is string => id !== null),
      ),
    ),
  ]);
  return rows.map((row) => ({
    ...row,
    decidedByName: people.get(row.decidedById ?? "")?.fullName,
    cancelledByName: people.get(row.cancelledById ?? "")?.fullName,
  }));
}

/** El presupuesto ya está tomado. Un doble envío de la misma propuesta conserva su solicitud. */
async function request(
  ctx: CommandContext,
  budget: Budget,
  proposal: Exclude<BudgetProposal, { kind: "PURCHASE" }>,
  now: Date,
) {
  const pending = await ctx.tx
    .select()
    .from(budgetApproval)
    .where(and(eq(budgetApproval.budgetId, budget.id), eq(budgetApproval.status, "PENDING")));
  const existing = pending.find(({ proposal: p }) =>
    isBudgetDraftProposal(proposal)
      ? isBudgetDraftProposal(p)
      : p.kind === "TRANSFER" &&
        p.fromLineId === proposal.fromLineId &&
        p.toLineId === proposal.toLineId &&
        p.amount === proposal.amount &&
        p.reason === proposal.reason &&
        p.approvalId === proposal.approvalId,
  );
  if (existing) return { id: existing.id };
  return submitFinancialApproval(ctx, budget, proposal, now);
}

export async function submitFinancialApproval(
  ctx: CommandContext,
  budget: Budget,
  proposal: BudgetProposal,
  now: Date,
  id?: string,
) {
  const [row] = await ctx.tx
    .insert(budgetApproval)
    .values({
      id,
      budgetId: budget.id,
      committeeId: budget.committeeId,
      year: budget.year,
      proposal,
      requestedById: ctx.actor.personId,
      requestedAt: now,
    })
    .onConflictDoNothing({ target: budgetApproval.id })
    .returning({ id: budgetApproval.id });
  if (!row) throw new DomainError(t("T-5169"));
  await ctx.audit({
    action: "budget-approval.requested",
    entityType: "budget_approval",
    entityId: row.id,
    after: { budgetId: budget.id, proposal },
  });
  await notifyVpFinance(ctx, now, {
    title: tList("T-5162")[0],
    body: proposalTitle(proposal),
    url: `/admin/avales?finanzas=${row.id}`,
    dedupeKey: `aval-financiero-pedido:${row.id}`,
  });
  return row;
}

/** El aviso a quien decide por la VP Financiera; sin semestre no hay a quién. */
export async function notifyVpFinance(
  ctx: CommandContext,
  now: Date,
  message: Parameters<typeof notifyApproval>[2],
): Promise<void> {
  const term = await getCurrentTerm(now, ctx.tx);
  if (term) await notifyApproval(ctx, await seatDeciders("VP_FINANCE", term.id, ctx.tx), message);
}

export function requestTransferAs(
  actor: Actor,
  input: TransferInput,
  scope: MovementScope,
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const { budget, proposal } = await validateTransfer(ctx, input, scope, now);
    return request(ctx, budget, proposal, now);
  });
}

/** Pide el aval de un presupuesto en borrador. La solicitud guarda lo que se presentó. */
export function requestBudgetApprovalAs(
  actor: Actor,
  id: string,
  scope: MovementScope,
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const budget = await lockCommitteeBudget(ctx, id, scope);
    if (budget.status !== "DRAFT" || budget.vpFinanceApprovedOn || !budget.submittedOn)
      throw new DomainError(t("T-5160"));
    const lines = await ctx.tx
      .select({ id: budgetLine.id, name: budgetLine.name, assigned: budgetLine.assigned })
      .from(budgetLine)
      .where(eq(budgetLine.budgetId, id))
      .orderBy(asc(budgetLine.sortOrder), asc(budgetLine.id));
    if (!lines.length) throw new DomainError(t("T-2291"));
    const presented = { submittedOn: budget.submittedOn, notes: budget.notes, lines };
    return request(
      ctx,
      budget,
      budget.kind === "EXTRAORDINARY"
        ? { kind: "EXTRAORDINARY", title: budget.title, ...presented }
        : { kind: "ORDINARY", year: budget.year, ...presented },
      now,
    );
  });
}

/** El comité conserva en el historial la versión del borrador que envió a la VP. */
export async function assertNoPendingBudgetApproval(ctx: CommandContext, id: string) {
  const rows = await ctx.tx
    .select({ proposal: budgetApproval.proposal })
    .from(budgetApproval)
    .where(and(eq(budgetApproval.budgetId, id), eq(budgetApproval.status, "PENDING")));
  if (rows.some(({ proposal }) => isBudgetDraftProposal(proposal)))
    throw new DomainError(t("T-5161"));
}

/** La solicitud y su presupuesto, tomado antes que ella. */
export async function lockFinancialApproval(ctx: CommandContext, id: string) {
  const [hint] = await ctx.tx
    .select({ budgetId: budgetApproval.budgetId })
    .from(budgetApproval)
    .where(eq(budgetApproval.id, id));
  if (!hint) throw new DomainError(t("T-032"));
  const budget = await lockBudget(ctx, hint.budgetId);
  const [row] = await ctx.tx
    .select()
    .from(budgetApproval)
    .where(eq(budgetApproval.id, id))
    .for("update");
  if (!row) throw new DomainError(t("T-032"));
  return { budget, row };
}

async function postTransfer(
  ctx: CommandContext,
  budget: Budget,
  row: Approval,
  p: TransferProposal,
  now: Date,
): Promise<string> {
  await validateTransfer(ctx, { budgetId: budget.id, ...p }, { committeeId: row.committeeId }, now);
  const values = {
    budgetId: budget.id,
    fromLineId: p.fromLineId,
    toLineId: p.toLineId,
    approvalId: p.approvalId,
    amount: p.amount,
    reason: p.reason,
    registeredById: ctx.actor.personId,
    createdAt: now,
  };
  const [posted] = await ctx.tx
    .insert(budgetTransfer)
    .values(values)
    .returning({ id: budgetTransfer.id });
  if (!posted) throw new Error("No se pudo registrar el traslado aprobado");
  await ctx.audit({
    action: "budget.transfer",
    entityType: "committee_budget",
    entityId: budget.id,
    after: { ...values, transferId: posted.id, approvalRequestId: row.id },
  });
  return posted.id;
}

/** Registra la fecha de la VP en el borrador que se le presentó. */
async function approveDraft(
  ctx: CommandContext,
  budget: Budget,
  row: Approval,
  now: Date,
): Promise<void> {
  if (
    budget.status !== "DRAFT" ||
    budget.kind !== row.proposal.kind ||
    budget.committeeId !== row.committeeId ||
    budget.vpFinanceApprovedOn
  )
    throw new DomainError(t("T-5160"));
  const on = todayKey(now);
  await ctx.tx
    .update(committeeBudget)
    .set({ vpFinanceApprovedOn: on })
    .where(eq(committeeBudget.id, budget.id));
  await ctx.audit({
    action: "budget.approved",
    entityType: "committee_budget",
    entityId: budget.id,
    after: { approver: "VP_FINANCE", on, approvalRequestId: row.id },
  });
}

/** Vuelve a comprobar lo aprobado y lo registra; devuelve el traslado, si lo era. */
async function applyApproval(
  ctx: CommandContext,
  budget: Budget,
  row: Approval,
  now: Date,
): Promise<string | null> {
  const p = row.proposal;
  if (p.kind === "TRANSFER") return postTransfer(ctx, budget, row, p, now);
  if (p.kind === "PURCHASE") await validatePurchase(ctx, budget, p);
  else await approveDraft(ctx, budget, row, now);
  return null;
}

export function decideFinancialApprovalAs(
  actor: Actor,
  id: string,
  raw: BoardDecision,
  now = new Date(),
) {
  return runCommand(actor, async (ctx) => {
    const input = readBoardDecision(raw);
    const authority = await requireApprovalAuthority(ctx, "VP_FINANCE", now);
    const { budget, row } = await lockFinancialApproval(ctx, id);
    if (row.cancellation) throw new DomainError(tList("T-5214")[3]);
    if (row.status !== "PENDING") throw new DomainError(t("T-2296"));
    const transferId =
      input.decision === "APPROVED" ? await applyApproval(ctx, budget, row, now) : null;
    const decision = {
      status: input.decision,
      decidedAt: now,
      decidedAs: authority,
      decidedById: actor.personId,
      decisionNote: input.note,
      transferId,
    };
    await ctx.tx.update(budgetApproval).set(decision).where(eq(budgetApproval.id, id));
    await ctx.audit({
      action: "budget-approval.decided",
      entityType: "budget_approval",
      entityId: id,
      before: { status: row.status },
      after: decision,
    });
    if (row.requestedById) {
      const url = await committeeFinanceUrl(row.committeeId);
      await notifyApproval(ctx, [row.requestedById], {
        title: tList("T-5162")[1],
        body: `${proposalTitle(row.proposal)} · ${boardApprovalLabel(input.decision)}${input.note ? ` · ${input.note}` : ""}`,
        url,
        dedupeKey: `aval-financiero-decidido:${id}`,
      });
    }
  });
}
