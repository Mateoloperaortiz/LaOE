import type { Metadata } from "next";
import { single, withQuery } from "@/app/_lib/search";
import { DownloadNotice } from "@/app/admin/_kit/DownloadNotice";
import { exportLimitNotice } from "@/app/admin/_kit/export-limit-notice";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { COMPLIANCE_FILTERS, complianceSummary, listCompliance } from "@/modules/permanence";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { RecordButton } from "../../_kit/RecordForm";
import { HeadCells } from "../../_kit/table";
import { FilterNav } from "../_ui/FilterNav";
import { BonusLink, ComplianceCells } from "./_ui/ComplianceCells";
import { recomputeAction } from "./actions";
import { BonusPanel } from "./BonusPanel";

// Cumplimiento de permanencia para GH (12-permanencia): una fila por persona y comité desde los
// snapshots, filtros de GH, recálculo a pedido y export con step-up.

export const metadata: Metadata = { title: t("T-788") };

export default async function CumplimientoPage({
  searchParams,
}: PageProps<"/admin/permanencia/cumplimiento">) {
  await requireAdminActor("/admin/permanencia/cumplimiento");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-788")} />;
  const filter = COMPLIANCE_FILTERS.find((key) => key === single(search.filtro)) ?? "todos";
  const [rows, summary] = await Promise.all([
    listCompliance(term.id, filter),
    complianceSummary(term.id),
  ]);
  const base = `/admin/permanencia/cumplimiento?termId=${term.id}`;
  const bonusHref =
    term.permanenceClosedAt === null ? withQuery(base, { filtro: filter, bono: "1" }) : null;
  const filterNames = tLabels("T-789", COMPLIANCE_FILTERS);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-788")}</h1>
          <p className="text-sm text-tinta-suave">
            {freshness(single(search.recalculando) === "1", summary.computedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TermFilter
            action="/admin/permanencia/cumplimiento"
            label={tList("T-570")[0]}
            term={term}
            terms={terms}
          />
          <RecordButton
            action={recomputeAction}
            hidden={{ termId: term.id }}
            className="boton-secundario min-h-8 px-3 py-1 text-sm"
          >
            {t("T-794")}
          </RecordButton>
          {bonusHref ? (
            <Link
              href={bonusHref}
              scroll={false}
              className="boton-calido min-h-8 px-3 py-1 text-sm"
            >
              {t("T-4860")}
            </Link>
          ) : null}
          <a
            href={`/api/export/permanencia?termId=${term.id}&filtro=${filter}`}
            className="boton-secundario min-h-8 px-3 py-1 text-sm"
          >
            {t("T-255")}
          </a>
        </div>
      </header>

      <DownloadNotice searchParams={search} />
      {single(search.bonoGuardado) === "1" ? <output>{t("T-4875")}</output> : null}
      {exportLimitNotice(rows.length)}
      <FilterNav
        label={tList("T-789")[0]}
        options={COMPLIANCE_FILTERS.map((key) => ({
          key,
          label: filterNames[key] ?? key,
          href: `${base}&filtro=${key}`,
        }))}
        current={filter}
      />

      {rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-797")}</p>
      ) : (
        <AdminTableRegion label={t("T-788")} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <HeadCells look="tight" columns={tList("T-790")} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-borde border-t">
                  <td className="py-2 pr-3 font-semibold">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link
                        href={`/admin/personas/${row.personId}?pestana=permanencia`}
                        className="underline"
                      >
                        {row.personName}
                      </Link>
                      {bonusHref ? <BonusLink row={row} bonusHref={bonusHref} /> : null}
                    </div>
                  </td>
                  <ComplianceCells row={row} />
                  <td className="py-2 pr-3 tabular-nums">
                    {row.state ? `${row.mandatoryAttended} / ${row.mandatoryTotal}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableRegion>
      )}
      {bonusHref && single(search.bono) === "1" ? (
        <BonusPanel termId={term.id} personId={single(search.persona)} filter={filter} />
      ) : null}
    </div>
  );
}

function freshness(recomputing: boolean, computedAt: Date | null): string {
  if (recomputing) return t("T-795");
  return computedAt ? t("T-796", { fecha: formatDateTime(computedAt) }) : t("T-797");
}
