import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { listEditionRefs } from "@/modules/events";
import { listPermissionsFor } from "@/modules/identity";
import {
  type BoardDecision,
  boardApprovalLabel,
  currentSeatAuthority,
  getMembershipRef,
  notifyApproval,
  readBoardDecision,
  requireApprovalAuthority,
  requireEditionOfficer,
  seatDeciders,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { editionBudget, editionPurchase } from "../schema";

type Budget = typeof editionBudget.$inferSelect;
type Purchase = typeof editionPurchase.$inferSelect;
const cents = (value: string) => Math.round(Number(value.replace(",", ".")) * 100);
const money = z
  .string()
  .trim()
  .regex(/^\d{1,11}([,.]\d{1,2})?$/)
  .transform(cents)
  .refine((n) => n > 0);
const line = z.string().trim().min(2).max(100);
const budgetInput = z
  .object({
    id: z.cuid2(),
    editionId: z.cuid2(),
    lines: z
      .array(z.object({ name: line, amount: money }))
      .min(1)
      .max(50),
  })
  .refine(
    ({ lines }) =>
      new Set(lines.map((item) => item.name.toLocaleLowerCase("es-CO"))).size === lines.length,
  );
const purchaseInput = z.object({
  id: z.cuid2(),
  budgetId: z.cuid2(),
  title: z.string().trim().min(2).max(160),
  line,
  amount: money,
  prerequest: z.string().trim().min(2).max(140),
});
const queue = "/app/macroeventos";
const reviewUrl = (id: string) => `${queue}?revision=1#b-${id}`;
const wrongState = () => new DomainError(t("T-6051"));
function sender(actor: Actor) {
  if (!actor.personId) throw new DomainError(t("T-032"));
  return actor.personId;
}
async function isOperator(personId: string, exec: Executor) {
  const member = await getMembershipRef(personId, exec);
  return (
    !!member &&
    ["ACTIVE", "HONORARY"].includes(member.status) &&
    (await listPermissionsFor(personId, exec)).some((p) => p.code === "ADMIN")
  );
}
async function notifyVP(
  ctx: CommandContext,
  now: Date,
  budgetId: string,
  id: string,
  body: string,
) {
  const term = await getCurrentTerm(now, ctx.tx);
  if (!term) throw wrongState();
  await notifyApproval(ctx, await seatDeciders("VP_FINANCE", term.id, ctx.tx), {
    title: t("T-6042"),
    body,
    url: reviewUrl(budgetId),
    dedupeKey: `edition-request:${id}`,
  });
}
export function proposeEditionBudgetAs(
  actor: Actor,
  raw: z.input<typeof budgetInput>,
  now = new Date(),
) {
  const data = budgetInput.parse(raw);
  return runCommand(actor, async (ctx) => {
    const requestedById = sender(actor);
    await requireEditionOfficer(requestedById, data.editionId, "FINANZAS", ctx.tx, now);
    const [saved] = await ctx.tx
      .insert(editionBudget)
      .values({
        ...data,
        lines: data.lines.map((row) => ({ name: row.name, cents: row.amount })),
        requestedById,
        requestedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: editionBudget.id });
    if (!saved) throw wrongState();
    await ctx.audit({
      action: "edition.budget-requested",
      entityType: "edition_budget",
      entityId: saved.id,
      after: { editionId: data.editionId },
    });
    await notifyVP(ctx, now, saved.id, saved.id, tList("T-6043")[0]);
  });
}
async function locked(ctx: CommandContext, id: string) {
  const [budget] = await ctx.tx
    .select()
    .from(editionBudget)
    .where(eq(editionBudget.id, id))
    .for("update");
  if (!budget || budget.status === "REJECTED") throw wrongState();
  return budget;
}
export function authorizeEditionBudgetAs(actor: Actor, id: string, day: string, now = new Date()) {
  return runCommand(actor, async (ctx) => {
    const recordedById = sender(actor);
    if (!(await isOperator(recordedById, ctx.tx))) throw new DomainError(t("T-032"));
    const budget = await locked(ctx, id);
    if (budget.authorizedOn || z.iso.date().parse(day) > todayKey(now)) throw wrongState();
    await ctx.tx
      .update(editionBudget)
      .set({ authorizedOn: day, recordedById })
      .where(eq(editionBudget.id, id));
    await ctx.audit({
      action: "edition.budget-authorized",
      entityType: "edition_budget",
      entityId: id,
      after: { authorizedOn: day },
    });
    await notifyApproval(ctx, [budget.requestedById], {
      title: t("T-6042"),
      body: tList("T-6047")[0],
      url: `${queue}/${budget.editionId}/presupuesto`,
      dedupeKey: `edition-de:${id}`,
    });
  });
}

function balances(budget: Budget, rows: Purchase[]) {
  return budget.lines.map(({ name, cents: assigned }) => {
    let paid = 0,
      committed = 0;
    for (const row of rows) {
      if (row.line !== name || row.status !== "APPROVED") continue;
      if (row.paidOn) paid += cents(row.amount);
      else committed += cents(row.amount);
    }
    return { name, assigned, committed, paid, available: assigned - committed - paid };
  });
}
async function checkFunds(ctx: CommandContext, budget: Budget, name: string, amount: number) {
  if (!budget.authorizedOn || budget.status !== "APPROVED") throw wrongState();
  const items = await ctx.tx
    .select()
    .from(editionPurchase)
    .where(eq(editionPurchase.budgetId, budget.id));
  const balance = balances(budget, items).find((row) => row.name === name);
  if (!balance || amount > balance.available) throw new DomainError(t("T-6050"));
}
export function requestEditionPurchaseAs(
  actor: Actor,
  raw: z.input<typeof purchaseInput>,
  now = new Date(),
) {
  const data = purchaseInput.parse(raw);
  return runCommand(actor, async (ctx) => {
    const requestedById = sender(actor);
    const budget = await locked(ctx, data.budgetId);
    await requireEditionOfficer(requestedById, budget.editionId, "FINANZAS", ctx.tx, now);
    await checkFunds(ctx, budget, data.line, data.amount);
    const [saved] = await ctx.tx
      .insert(editionPurchase)
      .values({
        ...data,
        editionId: budget.editionId,
        requestedById,
        requestedAt: now,
        amount: (data.amount / 100).toFixed(2),
      })
      .onConflictDoNothing()
      .returning({ id: editionPurchase.id });
    if (!saved) throw wrongState();
    await ctx.audit({
      action: "edition.purchase-requested",
      entityType: "edition_purchase",
      entityId: data.id,
      after: { budgetId: budget.id },
    });
    await notifyVP(ctx, now, budget.id, data.id, data.title);
  });
}
// Siempre bloqueamos primero el presupuesto. Una decisión simultánea ve el saldo ya comprometido.
async function lockPurchase(ctx: CommandContext, id: string) {
  const [ref] = await ctx.tx
    .select({ budgetId: editionPurchase.budgetId })
    .from(editionPurchase)
    .where(eq(editionPurchase.id, id));
  if (!ref) throw wrongState();
  const budget = await locked(ctx, ref.budgetId);
  const [purchase] = await ctx.tx
    .select()
    .from(editionPurchase)
    .where(eq(editionPurchase.id, id))
    .for("update");
  if (!purchase || purchase.budgetId !== budget.id || purchase.editionId !== budget.editionId)
    throw wrongState();
  return { budget, purchase };
}
export function decideEditionRequestAs(
  actor: Actor,
  kind: "budget" | "purchase",
  id: string,
  raw: BoardDecision,
  now = new Date(),
) {
  const { decision: status, note } = readBoardDecision(raw);
  return runCommand(actor, async (ctx) => {
    const authority = await requireApprovalAuthority(ctx, "VP_FINANCE", now);
    const values = { authority, status, note, decidedById: sender(actor), decidedAt: now };
    let target: Budget | Purchase;
    if (kind === "budget") {
      target = await locked(ctx, id);
      if (target.status !== "PENDING") throw wrongState();
      await ctx.tx.update(editionBudget).set(values).where(eq(editionBudget.id, id));
    } else {
      const { budget, purchase } = await lockPurchase(ctx, id);
      if (purchase.status !== "PENDING") throw wrongState();
      if (status === "APPROVED")
        await checkFunds(ctx, budget, purchase.line, cents(purchase.amount));
      target = purchase;
      await ctx.tx.update(editionPurchase).set(values).where(eq(editionPurchase.id, id));
    }
    await ctx.audit({
      action: "edition.reviewed",
      entityType: `edition_${kind}`,
      entityId: id,
      after: { status, authority },
    });
    await notifyApproval(ctx, [target.requestedById], {
      title: t("T-6042"),
      body: [
        "title" in target ? target.title : tList("T-6043")[0],
        boardApprovalLabel(status),
      ].join(" · "),
      url: `${queue}/${target.editionId}/presupuesto`,
      dedupeKey: `edition-review:${kind}:${id}`,
    });
  });
}
export function payEditionPurchaseAs(actor: Actor, id: string, day: string, now = new Date()) {
  return runCommand(actor, async (ctx) => {
    const { budget, purchase } = await lockPurchase(ctx, id);
    const paidById = sender(actor);
    await requireEditionOfficer(paidById, budget.editionId, "FINANZAS", ctx.tx, now);
    if (
      purchase.status !== "APPROVED" ||
      purchase.paidOn ||
      !purchase.decidedAt ||
      z.iso.date().parse(day) > todayKey(now) ||
      day < todayKey(purchase.decidedAt)
    )
      throw wrongState();
    await ctx.tx
      .update(editionPurchase)
      .set({ paidOn: day, paidById })
      .where(eq(editionPurchase.id, id));
    await ctx.audit({
      action: "edition.purchase-paid",
      entityType: "edition_purchase",
      entityId: id,
      after: { paidOn: day },
    });
  });
}

export async function editionBudgetsFor(
  personId: string,
  editionId: string | null,
  now = new Date(),
) {
  const db = getDb();
  if (editionId !== null) await requireEditionOfficer(personId, editionId, "FINANZAS", db, now);
  else if (
    !(await currentSeatAuthority(personId, "VP_FINANCE", db, now)) &&
    !(await isOperator(personId, db))
  )
    throw new DomainError(t("T-032"));
  const budgets = await db
    .select()
    .from(editionBudget)
    .where(editionId !== null ? eq(editionBudget.editionId, editionId) : undefined)
    .orderBy(desc(editionBudget.requestedAt));
  const [names, orders] = await Promise.all([
    listEditionRefs(budgets.map((row) => row.editionId)),
    db
      .select()
      .from(editionPurchase)
      .where(
        inArray(
          editionPurchase.budgetId,
          budgets.map((row) => row.id),
        ),
      )
      .orderBy(desc(editionPurchase.requestedAt)),
  ]);
  return budgets.map((budget) => {
    const purchases = orders.filter((order) => order.budgetId === budget.id);
    return {
      ...budget,
      name: names.get(budget.editionId)?.name,
      lines: balances(budget, purchases),
      purchases,
    };
  });
}
export async function pendingEditionReviews(personId: string, now = new Date()) {
  if (!(await currentSeatAuthority(personId, "VP_FINANCE", getDb(), now))) return [];
  const budgets = await editionBudgetsFor(personId, null, now);
  return budgets.flatMap((row) =>
    [
      ...(row.status === "PENDING"
        ? [{ id: row.id, title: tList("T-6043")[0], requestedAt: row.requestedAt }]
        : []),
      ...row.purchases.filter((p) => p.status === "PENDING"),
    ].map((item) => ({
      id: item.id,
      title: item.title,
      detail: row.name ?? "",
      href: reviewUrl(row.id),
      date: { kind: "arrived" as const, at: item.requestedAt },
    })),
  );
}
