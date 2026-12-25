import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { requireAdminActor } from "@/modules/identity";
import { listLedger } from "@/modules/participation";
import { getPeopleByIds, searchPeople } from "@/modules/people";
import { listAllTerms } from "@/modules/terms";
import { Pagination } from "@/shared/admin-kit";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { EntriesTable } from "./_ui/EntriesTable";
import { Filters, FoundPeople } from "./_ui/Filters";
import { AdjustPanel, ReversePanel } from "./_ui/Panels";

// Ledger de GH Points para GH (ADR-007, ADR-035): filtros, ajustes con motivo y reversiones.

export const metadata: Metadata = { title: t("T-622") };

const PAGE_SIZE = 50;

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
  const page = Math.max(1, Number.parseInt(single(search.pagina) || "1", 10) || 1);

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
  const nameOf = (id: string) => people.get(id)?.fullName.trim() ?? "";
  const totalPages = Math.max(1, Math.ceil(ledger.total / PAGE_SIZE));
  const current = new URLSearchParams();
  if (personId) current.set("personId", personId);
  if (termId) current.set("termId", termId);
  if (kind) current.set("kind", kind);
  if (page > 1) current.set("pagina", String(page));
  if (q) current.set("q", q);
  const hrefFor = (extra: Record<string, string>) => {
    const params = new URLSearchParams(current);
    for (const [key, value] of Object.entries(extra)) params.set(key, value);
    const text = params.toString();
    return text ? `/admin/ledger?${text}` : "/admin/ledger";
  };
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
      {q ? <FoundPeople people={found} hrefFor={hrefFor} /> : null}
      {personId ? (
        <p className="flex flex-wrap items-center gap-3">
          <span className="font-semibold">{nameOf(personId)}</span>
          <Link
            href={hrefFor({ accion: "ajustar" })}
            className="boton-primario min-h-9 px-4 py-1 text-sm"
          >
            {t("T-625")}
          </Link>
          <Link
            href={`/admin/personas/${personId}?pestana=participacion`}
            className="text-sm underline"
          >
            {tList("T-432")[3]}
          </Link>
        </p>
      ) : null}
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
