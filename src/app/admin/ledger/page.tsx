import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single, withQuery } from "@/app/_lib/search";
import { pageOf } from "@/app/admin/_kit/list-view";
import { requireAdminActor } from "@/modules/identity";
import { listLedger } from "@/modules/participation";
import { getPeopleByIds, personNameOf, searchPeople } from "@/modules/people";
import { listAllTerms } from "@/modules/terms";
import { buildHref, Pagination } from "@/shared/admin-kit";
import { t } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { EntriesTable } from "./_ui/EntriesTable";
import {
  Filters,
  type HrefFor,
  type LedgerQuery,
  PersonMatches,
  SelectedPerson,
} from "./_ui/Filters";
import { AdjustPanel, ReversePanel } from "./_ui/Panels";

// Ledger de GH Points para GH (ADR-007, ADR-035): filtros, ajustes con motivo y reversiones.

export const metadata: Metadata = { title: t("T-622") };

const PAGE_SIZE = 50;

/** Los enlaces de la pantalla: conservan los filtros y la página, y cambian solo lo que se pide. */
function ledgerLinks({ personId, termId, kind, q }: LedgerQuery, page: number): HrefFor {
  const current = { personId, termId, kind, pagina: page > 1 ? String(page) : "", q };
  const base = buildHref("/admin/ledger", current);
  return (extra) => withQuery(base, extra);
}

export default async function LedgerPage({ searchParams }: PageProps<"/admin/ledger">) {
  await requireAdminActor("/admin/ledger");
  const search = await searchParams;
  const query = {
    personId: single(search.personId),
    termId: single(search.termId),
    kind: single(search.kind),
    q: single(search.q).trim(),
  };
  const { personId, termId, kind, q } = query;
  const accion = single(search.accion);
  const entrada = single(search.entrada);
  const page = pageOf(search);

  const [terms, found, ledger] = await Promise.all([
    listAllTerms(),
    q ? searchPeople(q) : [],
    listLedger({
      personId: personId || undefined,
      termId: termId || undefined,
      kind,
      page,
      pageSize: PAGE_SIZE,
    }),
  ]);
  const people = await getPeopleByIds([
    ...new Set(
      [personId, ...ledger.rows.flatMap((row) => [row.personId, row.createdById ?? ""])].filter(
        Boolean,
      ),
    ),
  ]);
  const nameOf = (id: string) => personNameOf(people, id);
  const totalPages = Math.max(1, Math.ceil(ledger.total / PAGE_SIZE));
  const hrefFor = ledgerLinks(query, page);
  const backHref = hrefFor({});
  if (page > totalPages) redirect(hrefFor({ pagina: String(totalPages), accion, entrada }));
  const toReverse = entrada ? ledger.rows.find((row) => row.id === entrada) : undefined;
  const error = single(search.error);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-display-lg">{t("T-622")}</h1>
        <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
        <ErrorNotice>{error === "T-260" ? t("T-260") : error}</ErrorNotice>
      </header>
      <Filters query={query} terms={terms} />
      {q ? <PersonMatches people={found} hrefFor={hrefFor} /> : null}
      {personId ? <SelectedPerson id={personId} name={nameOf(personId)} hrefFor={hrefFor} /> : null}
      <EntriesTable entries={ledger.rows} terms={terms} nameOf={nameOf} hrefFor={hrefFor} />
      <Pagination
        page={page}
        totalPages={totalPages}
        hrefFor={(n) => hrefFor({ pagina: String(n) })}
      />
      {accion === "ajustar" && personId ? (
        <AdjustPanel
          person={{ id: personId, name: nameOf(personId) }}
          termId={termId}
          openTerms={terms.filter((item) => item.pointsClosedAt === null)}
          back={backHref}
        />
      ) : null}
      {accion === "revertir" && toReverse ? (
        <ReversePanel entry={toReverse} name={nameOf(toReverse.personId)} back={backHref} />
      ) : null}
    </div>
  );
}
