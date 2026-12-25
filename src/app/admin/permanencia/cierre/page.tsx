import type { Metadata } from "next";
import { requireStepUp } from "@/app/_lib/actor";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { CLOSING_FILTERS, filterClosingRows, listClosingRows } from "@/modules/permanence";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { FilterNav } from "../_ui/FilterNav";
import { ApplyPanel, ChangePanel, ConfirmAllPanel } from "./_ui/Panels";
import { DecisionButtons, PersonDecision } from "./_ui/PersonDecision";
import { ClosingStatus, SummaryCards } from "./_ui/Summary";

// Cierre de permanencia para GH (ADR-027, ADR-036): propuestas derivadas del snapshot, confirmación
// por persona (cambiar exige motivo), en bloque y aplicación con step-up.

export const metadata: Metadata = { title: t("T-798") };

/** Confirmar en bloque lo que falta y aplicar el cierre. */
function TermActions({
  base,
  undecided,
  people,
}: {
  base: string;
  undecided: number;
  people: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {undecided > 0 ? (
        <Link href={`${base}&accion=bloque`} className="boton-secundario">
          {tList("T-803")[2]}
        </Link>
      ) : null}
      {people > 0 ? (
        <Link href={`${base}&accion=aplicar`} className="boton-calido">
          {tList("T-803")[3]}
        </Link>
      ) : null}
    </div>
  );
}

export default async function CierrePermanenciaPage({
  searchParams,
}: PageProps<"/admin/permanencia/cierre">) {
  const actor = await requireAdminActor("/admin/permanencia/cierre");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-798")} />;
  const filter = CLOSING_FILTERS.find((key) => key === single(search.filtro)) ?? "ALL";
  const accion = single(search.accion);
  const bloque = single(search.bloque);
  const base = `/admin/permanencia/cierre?termId=${term.id}`;
  const hrefOf = (key: string) => (key === "ALL" ? base : `${base}&filtro=${key}`);
  const closable = Boolean(term.pointsClosedAt) && !term.permanenceClosedAt;
  if ((accion === "bloque" || accion === "aplicar") && closable) {
    requireStepUp(actor, `${base}&accion=${accion}`);
  }
  const { rows, summary } = await listClosingRows(term.id);
  const visible = filterClosingRows(rows, filter);
  const editing = rows.find((row) => row.personId === single(search.persona));
  const fields = { termId: term.id, filtro: filter === "ALL" ? "" : filter };
  const filterNames = tLabels("T-816", CLOSING_FILTERS);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-798")}</h1>
          <p className="text-sm text-tinta-suave">{t("T-644", { término: term.code })}</p>
          <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <DoneNotice look="blue">{bloque ? t("T-812", { n: bloque }) : null}</DoneNotice>
          <DoneNotice look="blue">{single(search.aplicado) === "1" ? t("T-811") : null}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <TermFilter action="/admin/permanencia/cierre" term={term} terms={terms} />
      </header>

      <ClosingStatus term={term} summary={summary} />

      {summary.pendingEvaluations > 0 && !term.permanenceClosedAt ? (
        <p className="rounded-xl border border-borde bg-fondo px-4 py-3 font-semibold">
          {t("T-813", { n: summary.pendingEvaluations })}
        </p>
      ) : null}

      <SummaryCards summary={summary} />

      {closable ? (
        <TermActions base={base} undecided={summary.undecided} people={rows.length} />
      ) : null}

      <FilterNav
        label={tList("T-816")[0]}
        options={CLOSING_FILTERS.map((key) => ({
          key,
          label: filterNames[key] ?? key,
          href: hrefOf(key),
        }))}
        current={filter}
      />

      {visible.length === 0 ? (
        <p className="text-tinta-suave">
          {rows.length === 0 ? t("T-814", { término: term.code }) : t("T-256")}
        </p>
      ) : (
        <ul className="flex list-none flex-col gap-4 p-0">
          {visible.map((row) => (
            <PersonDecision key={row.personId} row={row}>
              {closable ? (
                <DecisionButtons
                  row={row}
                  fields={fields}
                  changeHref={`${hrefOf(filter)}&persona=${row.personId}`}
                />
              ) : null}
            </PersonDecision>
          ))}
        </ul>
      )}

      {closable ? (
        <>
          {editing ? (
            <ChangePanel row={editing} fields={fields} closeHref={hrefOf(filter)} />
          ) : null}
          {accion === "bloque" ? (
            <ConfirmAllPanel term={term} summary={summary} closeHref={base} />
          ) : null}
          {accion === "aplicar" ? (
            <ApplyPanel term={term} summary={summary} closeHref={base} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
