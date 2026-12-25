import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DownloadNotice } from "@/app/admin/_kit/DownloadNotice";
import { exportLimitNotice } from "@/app/admin/_kit/export-limit-notice";
import { resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireBoardActor } from "@/modules/identity";
import { boardExportRows, boardIndicators } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { pct } from "../_kit/figures";
import { PlainTable } from "../_kit/PlainTable";
import { StatCard } from "../_kit/StatCard";

// Panel de la junta (ADR-036): ADMIN o BOARD ven agregados del término sin nombres ni correos; el
// CSV sale por `/api/export/junta` sin step-up porque no lleva datos personales.

export const metadata: Metadata = { title: t("T-821") };

type Indicators = NonNullable<Awaited<ReturnType<typeof boardIndicators>>>;

const cellClass = "py-2 pr-3 tabular-nums";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-display-md">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Cards({ cards }: { cards: Indicators["cards"] }) {
  const [
    active,
    newcomers,
    retention,
    onTrack,
    atRisk,
    outOfReach,
    attendance,
    integrations,
    assemblies,
  ] = tList("T-823");
  return (
    <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
      <StatCard label={active} value={cards.active} />
      <StatCard label={newcomers} value={cards.newcomers} />
      <StatCard label={retention} value={pct(cards.retention)} />
      <StatCard label={onTrack} value={cards.enCamino} />
      <StatCard label={atRisk} value={cards.enRiesgo} />
      <StatCard label={outOfReach} value={cards.noAlcanza} />
      <StatCard label={attendance} value={pct(cards.meetingAttendance)} />
      <StatCard label={integrations} value={cards.integrations} />
      <StatCard label={assemblies} value={cards.assemblies} />
    </dl>
  );
}

function Retention({ rows, title }: { rows: Indicators["retention"]; title: string }) {
  return (
    <PlainTable label={title} columns={tList("T-825")} gap="pr-3">
      {rows.map((row) => (
        <tr key={row.termCode} className="border-borde border-t">
          <td className="py-2 pr-3 font-semibold">{row.termCode}</td>
          <td className={cellClass}>{row.withCommittee}</td>
          <td className={cellClass}>{row.continued ?? "—"}</td>
          <td className={cellClass}>{pct(row.retention)}</td>
          <td className={cellClass}>{row.newcomers}</td>
        </tr>
      ))}
    </PlainTable>
  );
}

function Newcomers({ committees }: { committees: Indicators["committees"] }) {
  if (committees.length === 0) return <p className="text-tinta-suave">{t("T-827")}</p>;
  return (
    <ul className="flex list-none flex-wrap gap-2 p-0">
      {committees.map((item) => (
        <li
          key={item.committeeId}
          className="rounded-xl border border-borde bg-fondo px-3 py-2 text-sm"
        >
          <span className="font-semibold">{item.committeeName}</span>{" "}
          <span className="tabular-nums">{item.newcomers}</span>
        </li>
      ))}
    </ul>
  );
}

function CommitteeTable({ rows, title }: { rows: Indicators["committees"]; title: string }) {
  return (
    <PlainTable label={title} columns={tList("T-828")} gap="pr-3">
      {rows.map((item) => (
        <tr key={item.committeeId} className="border-borde border-t">
          <td className="py-2 pr-3 font-semibold">{item.committeeName}</td>
          <td className={cellClass}>{item.members}</td>
          <td className={cellClass}>{item.enCamino}</td>
          <td className={cellClass}>{item.enRiesgo}</td>
          <td className={cellClass}>{item.noAlcanza}</td>
          <td className={cellClass}>{item.meetings}</td>
          <td className={cellClass}>{pct(item.attendance)}</td>
        </tr>
      ))}
    </PlainTable>
  );
}

/** Cuántas hubo, cuántos registros sumaron y el promedio de cada una. */
function OccasionStats({ label, stats }: { label: string; stats: Indicators["integrations"] }) {
  const figures = [
    [stats.held, t("T-848")],
    [stats.checkIns, t("T-849")],
    [stats.average ?? "—", t("T-850")],
  ];
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
      <dt className="eyebrow text-xs">{label}</dt>
      <dd className="flex flex-wrap gap-4 tabular-nums">
        {figures.map(([value, name]) => (
          <span key={name}>
            <span className="font-display text-display-md leading-none">{value}</span>{" "}
            <span className="text-sm text-tinta-suave">{name}</span>
          </span>
        ))}
      </dd>
    </div>
  );
}

export default async function JuntaPage({ searchParams }: PageProps<"/admin/junta">) {
  await requireBoardActor("/admin/junta");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  const data = term ? await boardIndicators(term.id) : null;
  if (!term || !data) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-display-lg">{t("T-821")}</h1>
        <p className="text-tinta-suave">{t("T-827")}</p>
      </div>
    );
  }
  const [retention, newcomers, committees, atRisk, occasions] = tList("T-824");
  const [, , , , , , , integrations, assemblies] = tList("T-823");
  const empty =
    data.retention.every((row) => row.withCommittee === 0) && data.committees.length === 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-821")}</h1>
          <p className="text-tinta-suave">{t("T-822")}</p>
          {data.computedAt ? (
            <p className="text-sm text-tinta-suave">
              {t("T-796", { fecha: formatDateTime(data.computedAt) })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TermFilter action="/admin/junta" label={tList("T-570")[0]} term={term} terms={terms} />
          <a
            href={`/api/export/junta?termId=${term.id}`}
            className="boton-secundario min-h-8 px-3 py-1 text-sm"
          >
            {t("T-255")}
          </a>
        </div>
      </header>

      <DownloadNotice searchParams={search} />
      {/* Las filas de `/api/export/junta`: las arma y las cuenta la misma función. */}
      {exportLimitNotice(boardExportRows(data).length)}
      {empty ? <p className="text-tinta-suave">{t("T-827")}</p> : null}
      <Cards cards={data.cards} />
      <Section id="retencion" title={retention}>
        <p className="text-sm text-tinta-suave">{t("T-826")}</p>
        <Retention rows={data.retention} title={retention} />
      </Section>
      <Section id="nuevos" title={newcomers}>
        <Newcomers committees={data.committees} />
      </Section>
      <Section id="comites" title={`${committees} · ${atRisk}`}>
        <CommitteeTable rows={data.committees} title={committees} />
      </Section>
      <Section id="ocasiones" title={occasions}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <OccasionStats label={integrations} stats={data.integrations} />
          <OccasionStats label={assemblies} stats={data.assemblies} />
        </dl>
      </Section>
    </div>
  );
}
