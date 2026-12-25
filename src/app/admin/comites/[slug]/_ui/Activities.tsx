import { single } from "@/app/_lib/search";
import { listEditionsByCommittee } from "@/modules/events";
import {
  listCommitteeScores,
  listOccasions,
  rankCommittees,
  surveySummaryForCommittee,
} from "@/modules/participation";
import { occasionKindLabel, occasionStatusCell } from "@/modules/participation/admin";
import type { InternalCommittee } from "@/modules/people";
import type { TermRow } from "@/modules/terms";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PlainTableHead, TableHead } from "../../../personas/_ui/fields";
import type { AreaProps } from "./area-props";
import { areaHref } from "./href";
import { NewOccasionPanel, SeriesPanel } from "./OccasionPanels";

const decimal = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const percentage = new Intl.NumberFormat("es-CO", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Actividades: la participación del comité, sus ocasiones y encuestas, y las ediciones que organiza. */
export function Activities({ access, term, search }: AreaProps) {
  const { committee } = access.roster;
  const canOperate = access.capabilities.has("OCCASIONS");
  const accion = canOperate ? single(search.accion) : "";
  const frame = {
    slug: committee.slug,
    area: "actividades",
    error: single(search.error),
  } as const;
  return (
    <div className="flex flex-col gap-8">
      {canOperate ? <CreateLinks slug={committee.slug} /> : null}
      <Score committee={committee} term={term} />
      <Occasions committeeId={committee.id} term={term} canOperate={canOperate} />
      <Surveys committee={committee} term={term} canOperate={canOperate} />
      {access.capabilities.has("EVENTS") ? <Editions committeeId={committee.id} /> : null}
      {accion === "nueva" ? <NewOccasionPanel frame={frame} /> : null}
      {accion === "serie" ? <SeriesPanel frame={frame} /> : null}
    </div>
  );
}

function CreateLinks({ slug }: { slug: string }) {
  const [nuevaOcasion, crearSerie] = tList("T-652");
  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-653")}</p>
      <div className="flex flex-wrap gap-3">
        <Link
          href={areaHref(slug, "actividades", { accion: "nueva" })}
          data-shortcut="crear-aqui"
          className="boton-primario"
        >
          {nuevaOcasion}
        </Link>
        <Link
          href={areaHref(slug, "actividades", { accion: "serie" })}
          className="boton-secundario"
        >
          {crearSerie}
        </Link>
      </div>
    </div>
  );
}

async function Score({ committee, term }: { committee: InternalCommittee; term: TermRow | null }) {
  const participacion = tList("T-651")[2];
  const [scores, ranking] = term
    ? await Promise.all([listCommitteeScores(committee.id, term.id), rankCommittees(term.id)])
    : [[], []];
  const mine = ranking.find((item) => item.row.committeeId === committee.id);
  return (
    <section aria-label={participacion} className="flex flex-col gap-3">
      <h2 className="text-display-md">{participacion}</h2>
      {mine ? <RankingScore {...mine} /> : null}
      {scores.length === 0 ? (
        <p className="text-tinta-suave">{t("T-606")}</p>
      ) : (
        <AdminTableRegion label={committee.name} className="overflow-x-auto">
          <table className="w-full text-sm">
            <PlainTableHead labels={tList("T-657")} />
            <tbody>
              {scores.map((row) => (
                <tr key={row.id} className="border-borde border-t">
                  <td className="py-2 pr-4 font-semibold">
                    <Link href={`/admin/ocasiones/${row.occasionId}`}>{row.occasionTitle}</Link>
                  </td>
                  <td className="py-2 pr-4">{formatDateTime(row.occasionStartsAt)}</td>
                  <td className="py-2 pr-4">{row.present}</td>
                  <td className="py-2 pr-4">{row.eligible}</td>
                  <td className="py-2 pr-4">{Math.round(row.rate * 100)} %</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableRegion>
      )}
    </section>
  );
}

function RankingScore({ row, total }: Awaited<ReturnType<typeof rankCommittees>>[number]) {
  if (row.rankingMetric !== "COMBINED") {
    return (
      <p className="font-semibold">
        {percentage.format(row.score)} · {tList("T-543")[2]}: {percentage.format(row.rawScore)}
      </p>
    );
  }
  return (
    <>
      <p className="font-semibold">
        {t("T-3557")}: {t("T-3565", { n: decimal.format(total / 100) })}
      </p>
      <p className="text-sm text-tinta-suave">{t("T-3558")}</p>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 text-sm">
        <dt>{t("T-3559")}</dt>
        <dd className="text-right tabular-nums">
          {row.ghAverage === null ? t("T-3574") : decimal.format(row.ghAverage)}
        </dd>
        <dt>{t("T-3560")}</dt>
        <dd className="text-right tabular-nums">{row.activeMembers ?? t("T-3574")}</dd>
        <dt>{t("T-3562")}</dt>
        <dd className="text-right tabular-nums">{percentage.format(row.attendanceScore)}</dd>
      </dl>
    </>
  );
}

async function Occasions({
  committeeId,
  term,
  canOperate,
}: {
  committeeId: string;
  term: TermRow | null;
  canOperate: boolean;
}) {
  const titulo = tList("T-651")[3];
  const { rows } = term
    ? await listOccasions({ q: "", termId: term.id, committeeId, page: 1, pageSize: 100 })
    : { rows: [] };
  return (
    <section aria-label={titulo} className="flex flex-col gap-3">
      <h2 className="text-display-md">{titulo}</h2>
      {rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-256")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {rows.map((row) => {
            const cell = occasionStatusCell(row.status);
            return (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borde bg-fondo px-4 py-2"
              >
                <span className="flex flex-col">
                  {canOperate ? (
                    <Link href={`/admin/ocasiones/${row.id}`} className="font-semibold">
                      {row.title}
                    </Link>
                  ) : (
                    <span className="font-semibold">{row.title}</span>
                  )}
                  <span className="text-sm text-tinta-suave">
                    {occasionKindLabel(row)} · {formatDateTime(row.startsAt)} · {row.points} GH
                    Points
                  </span>
                </span>
                <Insignia fondo={cell.badge}>{cell.text}</Insignia>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function average(value: number | null): string {
  return value === null ? "—" : value.toFixed(1);
}

async function Surveys({
  committee,
  term,
  canOperate,
}: {
  committee: InternalCommittee;
  term: TermRow | null;
  canOperate: boolean;
}) {
  const summary = term ? await surveySummaryForCommittee(term.id, committee.id) : null;
  return (
    <section aria-label={t("T-1167")} className="flex flex-col gap-3">
      <h2 className="text-display-md">{t("T-1167")}</h2>
      {!summary || summary.rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-1170")}</p>
      ) : (
        <>
          <p className="font-semibold">
            {t("T-1169", { promedio: average(summary.average), n: summary.answered })}
          </p>
          <AdminTableRegion
            label={committee.name}
            className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde"
          >
            <table className="w-full text-left text-sm">
              <TableHead labels={tList("T-1168").slice(0, 3)} />
              <tbody>
                {summary.rows.map((row) => (
                  <tr key={row.occasionId} className="border-t border-borde">
                    <td className="px-3 py-2 font-semibold">
                      {canOperate ? (
                        <Link href={`/admin/ocasiones/${row.occasionId}`}>{row.title}</Link>
                      ) : (
                        row.title
                      )}
                      <span className="block text-xs text-tinta-suave">
                        {formatDate(row.startsAt)}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {row.answered} / {row.invited}
                    </td>
                    <td className="px-3 py-2">{average(row.average)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTableRegion>
        </>
      )}
    </section>
  );
}

async function Editions({ committeeId }: { committeeId: string }) {
  const editions = await listEditionsByCommittee(committeeId);
  return (
    <section aria-label={t("T-2185")} className="flex flex-col gap-3">
      <h2 className="text-display-md">{t("T-2185")}</h2>
      {editions.length === 0 ? (
        <p className="text-tinta-suave">{t("T-256")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {editions.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border border-borde bg-fondo px-4 py-2"
            >
              <span className="font-semibold">
                {row.eventName} · {row.name}
              </span>
              <span className="text-sm text-tinta-suave">{formatDate(row.startsAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
