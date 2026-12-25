import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getPeopleByIds } from "@/modules/people";
import { listWorkCommitteeMemberIds } from "@/modules/permanence";
import {
  budgetLine,
  committeeBudget,
  eventApproval,
  financeCompanion,
  financeQuote,
  financeQuoteReview,
  financeSupplierNote,
} from "../schema";
import { type QuoteGrants, quoteAccess } from "./quote-access";
import { quoteState } from "./quote-rules";

type Access = Awaited<ReturnType<typeof quoteAccess>>;

async function assignments(access: Access) {
  if (!access.vp || !access.term) return null;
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

// Opciones válidas para un registro nuevo. La escritura repite el control bajo bloqueo del presupuesto.
async function choices(access: Access) {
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
          (!event.budgetId || event.budgetId === line.budgetId) &&
          line.year === Number(event.eventOn.slice(0, 4)),
      ),
    }))
    .filter((event) => event.lines.length > 0);
}

function grouped<T>(rows: T[], key: (row: T) => string) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const group = result.get(k);
    if (group) group.push(row);
    else result.set(k, [row]);
  }
  return result;
}

async function currentQuotes(access: Access, committeeId: string) {
  const ids = access.committees
    .filter((c) => !committeeId || c.id === committeeId || c.slug === committeeId)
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
  const byQuote = grouped(reviews, (row) => row.quoteId);
  const versions = rows.map(({ quote, line, budget }) => ({
    ...quote,
    line,
    budget,
    reviews: byQuote.get(quote.id) ?? [],
  }));
  const bySeries = grouped(versions, (row) => row.seriesId);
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

/** Los permisos se resuelven antes de consultar. La guía común nunca incorpora enlaces de otros comités. */
export async function getQuoteWorkspace(
  personId: string,
  grants: QuoteGrants,
  { view, committeeId, sourceId }: { view: string; committeeId: string; sourceId: string },
) {
  const access = await quoteAccess(personId, grants);
  if (!access.allowed) return null;
  const suppliers = view === "proveedores";
  const companions = view === "caf" && access.vp;
  const showQuotes = !suppliers && !companions;
  const db = getDb();
  const [quotes, options, team, notes, source] = await Promise.all([
    showQuotes ? currentQuotes(access, committeeId) : [],
    showQuotes ? choices(access) : [],
    companions ? assignments(access) : null,
    suppliers
      ? db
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
          .orderBy(desc(financeSupplierNote.occurredOn), desc(financeSupplierNote.createdAt))
      : [],
    suppliers && sourceId && access.committees.length > 0
      ? db
          .select({ supplier: financeQuote.supplier })
          .from(financeQuote)
          .where(
            and(
              eq(financeQuote.id, sourceId),
              inArray(
                financeQuote.committeeId,
                access.committees.map((c) => c.id),
              ),
            ),
          )
      : [],
  ]);
  return { access, quotes, options, team, notes, supplier: source[0]?.supplier ?? "" };
}

export type QuoteWorkspace = NonNullable<Awaited<ReturnType<typeof getQuoteWorkspace>>>;
