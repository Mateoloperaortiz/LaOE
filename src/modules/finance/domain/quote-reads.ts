import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getPeopleByIds } from "@/modules/people";
import { listWorkCommitteeMemberIds } from "@/modules/permanence";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { groupBy } from "@/shared/lib/group-by";
import {
  budgetLine,
  committeeBudget,
  eventApproval,
  financeCompanion,
  financeQuote,
  financeQuoteReview,
  financeSupplierNote,
} from "../schema";
import { eventFitsBudget } from "./event-approvals";
import { type QuoteAccess, type QuoteGrants, quoteAccess } from "./quote-access";
import { quoteState } from "./quote-rules";

/** Quién acompaña a cada comité este semestre. Solo la ve la VP Financiera. */
export async function getCompanionAssignments(access: QuoteAccess) {
  if (!access.vp || !access.term) throw new DomainError(t("T-032"));
  const [rows, ids] = await Promise.all([
    getDb().select().from(financeCompanion).where(eq(financeCompanion.termId, access.term.id)),
    listWorkCommitteeMemberIds(access.term.id, "CAF"),
  ]);
  const people = await getPeopleByIds(ids);
  return {
    term: access.term.code,
    companions: [...people.values()]
      .map(({ id, fullName }) => ({ id, fullName }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "es")),
    committees: access.committees.map(({ id, name }) => {
      const companionId = rows.find((c) => c.committeeId === id)?.personId;
      return { id, name, companionId: companionId && people.has(companionId) ? companionId : "" };
    }),
  };
}

export type CompanionAssignments = Awaited<ReturnType<typeof getCompanionAssignments>>;

// Solo arma las opciones del formulario: `sendQuoteAs` repite estas reglas con el presupuesto
// bloqueado.
async function quotableEvents(access: QuoteAccess) {
  const ids = access.committees.filter((row) => row.canSubmit).map((row) => row.id);
  if (ids.length === 0) return [];
  const db = getDb();
  const [events, lines] = await Promise.all([
    db
      .select({
        id: eventApproval.id,
        title: eventApproval.title,
        eventOn: eventApproval.eventOn,
        committeeId: eventApproval.committeeId,
        budgetId: eventApproval.budgetId,
      })
      .from(eventApproval)
      .where(and(inArray(eventApproval.committeeId, ids), ne(eventApproval.status, "REJECTED")))
      .orderBy(desc(eventApproval.eventOn), asc(eventApproval.title)),
    db
      .select({
        id: budgetLine.id,
        name: budgetLine.name,
        budgetId: committeeBudget.id,
        committeeId: committeeBudget.committeeId,
        budget: committeeBudget.title,
        year: committeeBudget.year,
      })
      .from(budgetLine)
      .innerJoin(committeeBudget, eq(budgetLine.budgetId, committeeBudget.id))
      .where(and(inArray(committeeBudget.committeeId, ids), eq(committeeBudget.status, "OPEN")))
      .orderBy(asc(committeeBudget.title), asc(budgetLine.sortOrder)),
  ]);
  return events
    .map((event) => ({
      ...event,
      lines: lines.filter(
        (line) =>
          line.committeeId === event.committeeId &&
          eventFitsBudget(event, { id: line.budgetId, year: line.year }),
      ),
    }))
    .filter((event) => event.lines.length > 0);
}

async function currentQuotes(access: QuoteAccess, committeeIdOrSlug: string) {
  const ids = access.committees
    .filter((c) => !committeeIdOrSlug || c.id === committeeIdOrSlug || c.slug === committeeIdOrSlug)
    .map((c) => c.id);
  if (ids.length === 0) return [];
  const db = getDb();
  const rows = await db
    .select({ quote: financeQuote, line: budgetLine.name, budget: committeeBudget.title })
    .from(financeQuote)
    .innerJoin(budgetLine, eq(budgetLine.id, financeQuote.lineId))
    .innerJoin(
      committeeBudget,
      and(
        eq(committeeBudget.id, budgetLine.budgetId),
        eq(committeeBudget.committeeId, financeQuote.committeeId),
      ),
    )
    .where(inArray(financeQuote.committeeId, ids))
    .orderBy(
      desc(financeQuote.eventOn),
      asc(financeQuote.eventId),
      asc(budgetLine.sortOrder),
      asc(financeQuote.lineId),
      asc(financeQuote.amount),
      desc(financeQuote.version),
    );
  if (!rows.length) return [];
  const reviews = await db
    .select()
    .from(financeQuoteReview)
    .where(
      inArray(
        financeQuoteReview.quoteId,
        rows.map((r) => r.quote.id),
      ),
    )
    .orderBy(asc(financeQuoteReview.createdAt));
  const byQuote = groupBy(reviews, (row) => row.quoteId);
  const versions = rows.map(({ quote, line, budget }) => ({
    ...quote,
    line,
    budget,
    reviews: byQuote.get(quote.id) ?? [],
  }));
  const bySeries = groupBy(versions, (row) => row.seriesId);
  return versions
    .filter((row) => !row.supersededAt)
    .map((row) => ({
      ...row,
      state: quoteState(row.reviews),
      history: (bySeries.get(row.seriesId) ?? [])
        .filter((v) => v.supersededAt)
        .sort((a, b) => b.version - a.version),
    }));
}

/** El acceso a las cotizaciones, o `null` si la persona no tiene ninguno. Se resuelve antes de consultar. */
export async function getQuoteAccess(
  personId: string,
  grants: QuoteGrants,
): Promise<QuoteAccess | null> {
  const access = await quoteAccess(personId, grants);
  return access.allowed ? access : null;
}

export async function getQuoteBoard(access: QuoteAccess, committeeIdOrSlug: string) {
  const [quotes, options] = await Promise.all([
    currentQuotes(access, committeeIdOrSlug),
    quotableEvents(access),
  ]);
  return { quotes, options };
}

export type QuoteBoardData = Awaited<ReturnType<typeof getQuoteBoard>>;

/** La guía común de proveedores, y el de la cotización de origen. Nunca incorpora enlaces de otros comités. */
export async function getSupplierNotes(access: QuoteAccess, sourceQuoteId: string) {
  const db = getDb();
  const [notes, source] = await Promise.all([
    db
      .select({
        id: financeSupplierNote.id,
        supplier: financeSupplierNote.supplier,
        supplierKey: financeSupplierNote.supplierKey,
        service: financeSupplierNote.service,
        occurredOn: financeSupplierNote.occurredOn,
        role: financeSupplierNote.role,
        aspect: financeSupplierNote.aspect,
        experience: financeSupplierNote.experience,
        note: financeSupplierNote.note,
      })
      .from(financeSupplierNote)
      .orderBy(desc(financeSupplierNote.occurredOn), desc(financeSupplierNote.createdAt)),
    sourceQuoteId && access.committees.length > 0
      ? db
          .select({ supplier: financeQuote.supplier })
          .from(financeQuote)
          .where(
            and(
              eq(financeQuote.id, sourceQuoteId),
              inArray(
                financeQuote.committeeId,
                access.committees.map((c) => c.id),
              ),
            ),
          )
      : [],
  ]);
  return { notes, supplier: source[0]?.supplier ?? "" };
}

export type SupplierNotes = Awaited<ReturnType<typeof getSupplierNotes>>;
