import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { listAllCommittees } from "@/modules/people";
import { hasWorkCommitteeMembership } from "@/modules/permanence";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  budgetLine,
  eventApproval,
  financeCompanion,
  financeQuote,
  financeQuoteReview,
  financeSupplierNote,
} from "../schema";
import { lockCommitteeBudget } from "./budget-lock";
import { type QuoteGrants, quoteAccess, reviewerAccess } from "./quote-access";
import {
  QUOTE_FEEDBACK,
  quoteSupportUrl,
  SUPPLIER_ASPECTS,
  SUPPLIER_EXPERIENCES,
  supplierKey,
} from "./quote-rules";

const id = z.string().trim().min(1).max(80);
const supplier = z
  .string()
  .trim()
  .min(2)
  .max(200)
  .refine((value) => supplierKey(value).length > 1);
const quoteInput = z.object({
  requestId: z.cuid2().length(24),
  previousId: id.optional(),
  committeeId: id,
  eventId: id,
  lineId: id,
  supplier,
  amount: z.coerce.number().positive().max(9_999_999_999.99).multipleOf(0.01),
  concept: z.string().trim().min(2).max(500),
  supportUrl: z.string().trim(),
});

/** Retira la versión vigente que se reemplaza, que es del mismo comité, evento y rubro. */
async function supersedeQuote(
  ctx: CommandContext,
  previousId: string,
  scope: { committeeId: string; eventId: string; lineId: string },
) {
  const previous = await requireRow(
    ctx.tx
      .select()
      .from(financeQuote)
      .where(
        and(
          eq(financeQuote.id, previousId),
          eq(financeQuote.committeeId, scope.committeeId),
          eq(financeQuote.eventId, scope.eventId),
          eq(financeQuote.lineId, scope.lineId),
          isNull(financeQuote.supersededAt),
        ),
      )
      .for("update"),
    t("T-5681"),
  );
  await ctx.tx
    .update(financeQuote)
    .set({ supersededAt: new Date() })
    .where(eq(financeQuote.id, previous.id));
  return previous;
}

export function sendQuoteAs(actor: Actor, raw: z.input<typeof quoteInput>, grants: QuoteGrants) {
  return runCommand(actor, async (ctx) => {
    const data = quoteInput.parse(raw);
    const supportUrl = quoteSupportUrl(data.supportUrl);
    if (!supportUrl) throw new DomainError(t("T-5673"), "supportUrl");
    const access = await quoteAccess(actor.personId, grants, ctx.tx);
    const committee = access.committees.find((c) => c.id === data.committeeId && c.canSubmit);
    if (!committee) throw new DomainError(t("T-032"));
    const line = await requireRow(
      ctx.tx
        .select({ budgetId: budgetLine.budgetId })
        .from(budgetLine)
        .where(eq(budgetLine.id, data.lineId)),
    );
    const budget = await lockCommitteeBudget(ctx, line.budgetId, { committeeId: committee.id });
    const [event] = await ctx.tx
      .select()
      .from(eventApproval)
      .where(and(eq(eventApproval.id, data.eventId), eq(eventApproval.committeeId, committee.id)))
      .for("share");
    if (
      !event ||
      budget.status !== "OPEN" ||
      event.status === "REJECTED" ||
      (event.budgetId && event.budgetId !== budget.id) ||
      Number(event.eventOn.slice(0, 4)) !== budget.year
    )
      throw new DomainError(t("T-5674"));
    let seriesId = data.requestId;
    let version = 1;
    if (data.previousId) {
      const previous = await supersedeQuote(ctx, data.previousId, {
        committeeId: committee.id,
        eventId: event.id,
        lineId: data.lineId,
      });
      seriesId = previous.seriesId;
      version = previous.version + 1;
    }
    const inserted = await requireRow(
      ctx.tx
        .insert(financeQuote)
        .values({
          id: data.requestId,
          committeeId: committee.id,
          seriesId,
          version,
          eventId: event.id,
          eventTitle: event.title,
          eventOn: event.eventOn,
          lineId: data.lineId,
          supplier: data.supplier,
          amount: data.amount,
          concept: data.concept,
          supportUrl,
          submittedById: access.personId,
        })
        .onConflictDoNothing()
        .returning({ id: financeQuote.id }),
      t("T-5681"),
    );
    await ctx.audit({
      action: "finance.quote.submit",
      entityType: "finance_quote",
      entityId: inserted.id,
      after: {
        seriesId,
        version,
        committeeId: committee.id,
        eventId: event.id,
        lineId: data.lineId,
      },
    });
    return inserted;
  });
}

const reviewInput = z.object({
  committeeId: id,
  quoteId: id,
  feedback: z.enum(QUOTE_FEEDBACK),
  note: z.string().trim().min(2).max(1500),
});

export function reviewQuoteAs(actor: Actor, raw: z.input<typeof reviewInput>) {
  return runCommand(actor, async (ctx) => {
    const data = reviewInput.parse(raw);
    const { personId, term, vp, caf } = await reviewerAccess(actor.personId, ctx.tx);
    if (!vp) {
      if (!term || !caf) throw new DomainError(t("T-5706"));
      await requireRow(
        ctx.tx
          .select({ id: financeCompanion.id })
          .from(financeCompanion)
          .where(
            and(
              eq(financeCompanion.termId, term.id),
              eq(financeCompanion.personId, personId),
              eq(financeCompanion.committeeId, data.committeeId),
            ),
          )
          .for("share"),
        t("T-5706"),
      );
    }
    const quote = await requireRow(
      ctx.tx
        .select()
        .from(financeQuote)
        .where(
          and(
            eq(financeQuote.id, data.quoteId),
            eq(financeQuote.committeeId, data.committeeId),
            isNull(financeQuote.supersededAt),
          ),
        )
        .for("update"),
      t("T-5681"),
    );
    if (quote.submittedById === personId) throw new DomainError(t("T-5682"));
    const role = vp ? "VP_FINANCE" : "CAF";
    const entry = await requireRow(
      ctx.tx
        .insert(financeQuoteReview)
        .values({
          quoteId: quote.id,
          role,
          authorId: personId,
          feedback: data.feedback,
          note: data.note,
        })
        .onConflictDoNothing()
        .returning({ id: financeQuoteReview.id }),
      t("T-5681"),
    );
    await ctx.audit({
      action: "finance.quote.review",
      entityType: "finance_quote_review",
      entityId: entry.id,
      after: { quoteId: quote.id, role, feedback: data.feedback },
    });
    return entry;
  });
}

export function assignFinanceCompanionAs(
  actor: Actor,
  committeeId: string,
  companionId: string | null,
) {
  return runCommand(actor, async (ctx) => {
    const { vp, term } = await reviewerAccess(actor.personId, ctx.tx);
    if (!term || !vp) throw new DomainError(t("T-032"));
    const committees = await listAllCommittees(ctx.tx);
    if (!committees.some((c) => c.id === committeeId && c.status !== "INACTIVE"))
      throw new DomainError(t("T-032"));
    if (companionId !== null) {
      if (!(await hasWorkCommitteeMembership(companionId, term.id, "CAF", ctx.tx)))
        throw new DomainError(t("T-5696"));
      await ctx.tx
        .insert(financeCompanion)
        .values({ termId: term.id, committeeId, personId: companionId })
        .onConflictDoUpdate({
          target: [financeCompanion.termId, financeCompanion.committeeId],
          set: { personId: companionId },
        });
    } else {
      await ctx.tx
        .delete(financeCompanion)
        .where(
          and(eq(financeCompanion.termId, term.id), eq(financeCompanion.committeeId, committeeId)),
        );
    }
    await ctx.audit({
      action: "finance.companion.assign",
      entityType: "committee",
      entityId: committeeId,
      after: { termId: term.id, companionId },
    });
  });
}

const experienceInput = z.object({
  requestId: z.cuid2().length(24),
  supplier,
  service: z.string().trim().min(2).max(200),
  occurredOn: z.iso.date(),
  aspect: z.enum(SUPPLIER_ASPECTS),
  experience: z.enum(SUPPLIER_EXPERIENCES),
  note: z.string().trim().min(2).max(1200),
});

export function recordSupplierNoteAs(actor: Actor, raw: z.input<typeof experienceInput>) {
  return runCommand(actor, async (ctx) => {
    const { personId, vp, caf } = await reviewerAccess(actor.personId, ctx.tx);
    if (!vp && !caf) throw new DomainError(t("T-032"));
    const { requestId, ...data } = experienceInput.parse(raw);
    if (data.occurredOn > todayKey()) throw new DomainError(t("T-5699"));
    const row = await requireRow(
      ctx.tx
        .insert(financeSupplierNote)
        .values({
          id: requestId,
          ...data,
          supplierKey: supplierKey(data.supplier),
          authorId: personId,
          role: vp ? "VP_FINANCE" : "CAF",
        })
        .onConflictDoNothing()
        .returning({ id: financeSupplierNote.id }),
      t("T-5681"),
    );
    await ctx.audit({
      action: "finance.supplier.experience",
      entityType: "finance_supplier_note",
      entityId: row.id,
      after: { aspect: data.aspect, experience: data.experience },
    });
    return row;
  });
}
