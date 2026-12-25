import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
import { CLOSING_FILTERS, filterClosingRows, listClosingRows } from "@/modules/permanence";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { FilterNav } from "../_ui/FilterNav";
import { ActionButton } from "../_ui/forms";
import { ApplyPanel, ChangePanel, ConfirmAllPanel } from "./_ui/Panels";
import { PersonDecision } from "./_ui/PersonDecision";
import { ClosingStatus, SummaryCards } from "./_ui/Summary";
import { confirmAction } from "./actions";

// Cierre de permanencia para GH (ADR-027, ADR-036): propuestas derivadas del snapshot, confirmación
// por persona (cambiar exige motivo), en bloque y aplicación con step-up.

export const metadata: Metadata = { title: t("T-798") };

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
  if ((accion === "bloque" || accion === "aplicar") && closable && !hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(`${base}&accion=${accion}`)}`);
  }
  const { rows, summary } = await listClosingRows(term.id);
  const visible = filterClosingRows(rows, filter);
  const editing = rows.find((row) => row.personId === single(search.persona));
  const fields = { termId: term.id, filtro: filter === "ALL" ? "" : filter };
  const [confirm, change, confirmAll, apply] = tList("T-803");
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
        <TermFilter
          action="/admin/permanencia/cierre"
          label={tList("T-570")[0]}
          term={term}
          terms={terms}
        />
      </header>

      <ClosingStatus term={term} summary={summary} />

      {summary.pendingEvaluations > 0 && !term.permanenceClosedAt ? (
        <p className="rounded-xl border border-borde bg-fondo px-4 py-3 font-semibold">
          {t("T-813", { n: summary.pendingEvaluations })}
        </p>
      ) : null}

      <SummaryCards summary={summary} />

      {closable ? (
        <div className="flex flex-wrap items-center gap-3">
          {summary.undecided > 0 ? (
            <Link href={`${base}&accion=bloque`} className="boton-secundario">
              {confirmAll}
            </Link>
          ) : null}
          {rows.length > 0 ? (
            <Link href={`${base}&accion=aplicar`} className="boton-calido">
              {apply}
            </Link>
          ) : null}
        </div>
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
                <div className="flex flex-wrap items-center gap-2">
                  {row.decided ? null : (
                    <ActionButton
                      action={confirmAction}
                      fields={{ ...fields, personId: row.personId, persona: row.personProposed }}
                      className="boton-calido min-h-9 px-4 py-1 text-sm"
                    >
                      {confirm}
                    </ActionButton>
                  )}
                  <Link
                    href={`${hrefOf(filter)}&persona=${row.personId}`}
                    className="boton-secundario min-h-9 px-4 py-1 text-sm"
                  >
                    {change}
                  </Link>
                </div>
              ) : null}
            </PersonDecision>
          ))}
        </ul>
      )}

      {editing && closable ? (
        <ChangePanel row={editing} fields={fields} closeHref={hrefOf(filter)} />
      ) : null}
      {accion === "bloque" && closable ? (
        <ConfirmAllPanel term={term} summary={summary} closeHref={base} />
      ) : null}
      {accion === "aplicar" && closable ? (
        <ApplyPanel term={term} summary={summary} closeHref={base} />
      ) : null}
    </div>
  );
}
