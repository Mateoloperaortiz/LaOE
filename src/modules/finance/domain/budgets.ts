import { isDeepStrictEqual } from "node:util";
import { eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { duplicateError } from "@/db/errors";
import { writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { listCommitteesByIds } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { budgetExpense, budgetLine, budgetTransfer, committeeBudget } from "../schema";
import { assertNoPendingBudgetDraftApproval } from "./budget-approvals";
import { lockBudget } from "./budget-lock";
import { APPROVERS, openingBlocker } from "./budget-pure";
import { BUDGET_KINDS, type BudgetLineRow } from "./budget-reads";

// Presupuestos (ADR-059, ADR-060): los lleva ADMIN, salvo la aprobación de la VP Financiera, que se
// pide como aval y la decide el cargo (ADR-208). Cada comando audita `budget.*`; no emite eventos.
// src/app exige ADMIN antes de llamar estos comandos.

export const budgetInputSchema = z
  .object({
    committeeId: z.string().trim().min(1),
    year: z.coerce.number().int().min(2000).max(2100),
    kind: z.enum(BUDGET_KINDS).default("ORDINARY"),
    title: z.string().trim().max(120).default(""),
    notes: z.string().trim().max(2000).default(""),
    submittedOn: z.union([z.literal(""), z.iso.date()]).default(""),
  })
  .refine((input) => input.kind !== "EXTRAORDINARY" || input.title.length > 0, {
    path: ["title"],
    message: t("T-260"),
  });

export type BudgetInput = z.input<typeof budgetInputSchema>;

/** Los rubros que admite un presupuesto. */
export const MAX_BUDGET_LINES = 40;

export const budgetLinesInputSchema = z.object({
  lines: z
    .array(
      z.object({
        id: z.string().trim().optional(),
        name: z.string().trim().min(1).max(80),
        assigned: z.coerce.number().min(0).max(1_000_000_000_000),
        sortOrder: z.coerce.number().int().min(0).default(0),
      }),
    )
    .max(MAX_BUDGET_LINES),
});

export const approveBudgetSchema = z.object({
  approver: z.enum(APPROVERS),
  on: z.iso.date(),
});

export const sanctionBudgetSchema = z.object({
  percent: z.coerce.number().min(0).max(100),
  reason: z.string().trim().min(2).max(500),
});

/** Lo que se escribe al crear y en borrador: ahí el tipo que llega es el del presupuesto. */
function toValues(input: z.output<typeof budgetInputSchema>) {
  return {
    committeeId: input.committeeId,
    year: input.year,
    kind: input.kind,
    title: input.kind === "EXTRAORDINARY" ? input.title : "",
    notes: input.notes,
    submittedOn: input.submittedOn || null,
  };
}

/** Un comité tiene un solo ordinario por año. */
function duplicateRejection(error: unknown, year: number): unknown {
  return duplicateError(
    error,
    "committee_budget_ordinary_unique",
    t("T-2287", { año: year }),
    "year",
  );
}

export function createBudgetAs(actor: Actor, raw: BudgetInput): Promise<{ id: string }> {
  return runCommand(actor, async (ctx) => {
    const values = toValues(budgetInputSchema.parse(raw));
    const refs = await listCommitteesByIds([values.committeeId]);
    if (refs.length === 0) {
      throw new DomainError(t("T-032"), "committeeId");
    }
    try {
      const row = await writtenRow(
        ctx.tx.insert(committeeBudget).values(values).returning({ id: committeeBudget.id }),
      );
      await ctx.audit({
        action: "budget.created",
        entityType: "committee_budget",
        entityId: row.id,
        after: values,
      });
      return row;
    } catch (error) {
      throw duplicateRejection(error, values.year);
    }
  });
}

/** En borrador se edita todo; abierto o cerrado, solo notas, actividad y fecha de presentación. */
export function updateBudgetAs(actor: Actor, id: string, raw: BudgetInput): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const current = await lockBudget(ctx, id);
    const input = budgetInputSchema.parse(raw);
    const values = toValues(input);
    const previous: typeof values = {
      committeeId: current.committeeId,
      year: current.year,
      kind: current.kind,
      title: current.title,
      notes: current.notes,
      submittedOn: current.submittedOn,
    };
    // Un borrador que cambia lo que se le presentó a la VP pide el aval de nuevo; mientras ella decide
    // no cambia (ADR-199).
    const revisesDraft = current.status === "DRAFT" && !isDeepStrictEqual(previous, values);
    if (revisesDraft) await assertNoPendingBudgetDraftApproval(ctx, id);
    const losesApproval = revisesDraft && current.vpFinanceApprovedOn !== null;
    const patch =
      current.status === "DRAFT"
        ? { ...values, ...(losesApproval ? { vpFinanceApprovedOn: null } : {}) }
        : {
            notes: values.notes,
            // Fuera de borrador manda el tipo guardado, no el que llega (ADR-123): un extraordinario
            // conserva su actividad si llega vacía y un ordinario no lleva.
            title: current.kind === "EXTRAORDINARY" ? input.title || current.title : "",
            submittedOn: values.submittedOn,
          };
    try {
      await ctx.tx.update(committeeBudget).set(patch).where(eq(committeeBudget.id, id));
    } catch (error) {
      throw duplicateRejection(error, values.year);
    }
    await ctx.audit({
      action: "budget.updated",
      entityType: "committee_budget",
      entityId: id,
      // El antes lleva también lo que este estado no deja tocar, para poder reconstruirlo (ADR-122).
      before: {
        status: current.status,
        ...(losesApproval ? { vpFinanceApprovedOn: current.vpFinanceApprovedOn } : {}),
        ...previous,
      },
      after: patch,
    });
  });
}

type LinesInput = z.output<typeof budgetLinesInputSchema>["lines"];

/** Si los rubros que llegan dicen algo distinto de los guardados; el orden no cuenta. */
function linesChanged(current: readonly BudgetLineRow[], lines: LinesInput): boolean {
  const byId = new Map(current.map((line) => [line.id, line]));
  return (
    lines.length !== current.length ||
    new Set(lines.map((line) => line.id)).size !== current.length ||
    lines.some((line) => {
      const previous = line.id ? byId.get(line.id) : undefined;
      return !previous || previous.name !== line.name || previous.assigned !== line.assigned;
    })
  );
}

/**
 * Un presupuesto abierto no cambia montos, no borra rubros ni crea uno con monto (ADR-208). Sí se
 * renombra, se reordena y se crea un rubro en cero, que sirve de destino de una reasignación.
 */
function keepsApprovedAmounts(current: readonly BudgetLineRow[], lines: LinesInput): boolean {
  const byId = new Map(current.map((line) => [line.id, line]));
  const kept = new Set(lines.flatMap((line) => (line.id && byId.has(line.id) ? [line.id] : [])));
  return (
    kept.size === current.length &&
    lines.every((line) => {
      const previous = line.id ? byId.get(line.id) : undefined;
      return previous ? previous.assigned === line.assigned : line.assigned === 0;
    })
  );
}

/** Un rubro con gastos o reasignaciones no se borra. */
async function assertUnused(ctx: CommandContext, removed: readonly BudgetLineRow[]): Promise<void> {
  const ids = removed.map((line) => line.id);
  const used = await ctx.tx.$count(budgetExpense, inArray(budgetExpense.lineId, ids));
  const moved = await ctx.tx.$count(
    budgetTransfer,
    or(inArray(budgetTransfer.fromLineId, ids), inArray(budgetTransfer.toLineId, ids)),
  );
  if (used > 0 || moved > 0) {
    throw new DomainError(t("T-2289", { rubro: removed[0]?.name ?? "" }), "lines");
  }
}

/**
 * Fija los rubros (ADMIN): actualiza los que siguen, crea los nuevos y borra solo los sin
 * movimientos. En borrador, cambiarlos con el aval de la VP ya dado lo deja sin aval.
 */
export function setBudgetLinesAs(
  actor: Actor,
  budgetId: string,
  raw: z.input<typeof budgetLinesInputSchema>,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const budget = await lockBudget(ctx, budgetId);
    if (budget.status === "CLOSED") {
      throw new DomainError(t("T-2204", { año: budget.year }));
    }
    const { lines } = budgetLinesInputSchema.parse(raw);
    const current = await ctx.tx.select().from(budgetLine).where(eq(budgetLine.budgetId, budgetId));
    if (budget.status === "DRAFT" && linesChanged(current, lines)) {
      await assertNoPendingBudgetDraftApproval(ctx, budgetId);
      if (budget.vpFinanceApprovedOn)
        await ctx.tx
          .update(committeeBudget)
          .set({ vpFinanceApprovedOn: null })
          .where(eq(committeeBudget.id, budgetId));
    }
    const keep = new Set(lines.map((line) => line.id));
    const removed = current.filter((line) => !keep.has(line.id));
    if (removed.length > 0) await assertUnused(ctx, removed);
    if (budget.status === "OPEN" && !keepsApprovedAmounts(current, lines)) {
      throw new DomainError(t("T-5164"), "lines");
    }
    if (removed.length > 0) {
      await ctx.tx.delete(budgetLine).where(
        inArray(
          budgetLine.id,
          removed.map((line) => line.id),
        ),
      );
    }
    for (const [index, line] of lines.entries()) {
      const values = {
        name: line.name,
        assigned: line.assigned,
        sortOrder: line.sortOrder || index,
      };
      if (line.id && current.some((row) => row.id === line.id)) {
        await ctx.tx.update(budgetLine).set(values).where(eq(budgetLine.id, line.id));
      } else {
        await ctx.tx.insert(budgetLine).values({ budgetId, ...values });
      }
    }
    await ctx.audit({
      action: "budget.lines-set",
      entityType: "committee_budget",
      entityId: budgetId,
      before: current.map(({ id, name, assigned }) => ({ id, name, assigned })),
      after: lines,
    });
  });
}

/**
 * ADMIN anota la aprobación de Desarrollo Estudiantil, que es un hecho externo a la casa (Regl.
 * art. 51 par. 1); la de la VP Financiera la decide su cargo.
 */
export function approveBudgetAs(
  actor: Actor,
  id: string,
  input: z.infer<typeof approveBudgetSchema>,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    await lockBudget(ctx, id);
    if (input.approver === "VP_FINANCE") throw new DomainError(t("T-5163"));
    await ctx.tx
      .update(committeeBudget)
      .set({ studentDevelopmentApprovedOn: input.on })
      .where(eq(committeeBudget.id, id));
    await ctx.audit({
      action: "budget.approved",
      entityType: "committee_budget",
      entityId: id,
      after: { approver: input.approver, on: input.on },
    });
  });
}

export function openBudgetAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const budget = await lockBudget(ctx, id);
    if (budget.status === "OPEN") {
      return;
    }
    const lines = await ctx.tx.$count(budgetLine, eq(budgetLine.budgetId, id));
    const blocker = openingBlocker({ ...budget, lines });
    if (blocker) {
      throw new DomainError(t(blocker));
    }
    await ctx.tx.update(committeeBudget).set({ status: "OPEN" }).where(eq(committeeBudget.id, id));
    await ctx.audit({
      action: "budget.opened",
      entityType: "committee_budget",
      entityId: id,
      before: { status: budget.status },
      after: { status: "OPEN" },
    });
  });
}

export function closeBudgetAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const budget = await lockBudget(ctx, id);
    if (budget.status === "CLOSED") {
      return;
    }
    await ctx.tx
      .update(committeeBudget)
      .set({ status: "CLOSED" })
      .where(eq(committeeBudget.id, id));
    await ctx.audit({
      action: "budget.closed",
      entityType: "committee_budget",
      entityId: id,
      before: { status: budget.status },
      after: { status: "CLOSED" },
    });
  });
}

/** Sanción por presentación tardía (Regl. art. 67): ajuste porcentual sobre lo asignado, con motivo. */
export function sanctionBudgetAs(
  actor: Actor,
  id: string,
  raw: z.input<typeof sanctionBudgetSchema>,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const input = sanctionBudgetSchema.parse(raw);
    const budget = await lockBudget(ctx, id);
    await ctx.tx
      .update(committeeBudget)
      .set({ sanctionPercent: input.percent, sanctionReason: input.reason })
      .where(eq(committeeBudget.id, id));
    await ctx.audit({
      action: "budget.sanctioned",
      entityType: "committee_budget",
      entityId: id,
      before: { sanctionPercent: budget.sanctionPercent, sanctionReason: budget.sanctionReason },
      after: input,
    });
  });
}
