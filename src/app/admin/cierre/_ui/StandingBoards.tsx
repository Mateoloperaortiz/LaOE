import type { getTermStanding } from "@/modules/participation";
import { Numeral } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatScore, formatShare } from "../../_kit/figures";

type Standing = NonNullable<Awaited<ReturnType<typeof getTermStanding>>>;
type Place = { rank: number; name: string; value: string };

function committeeValue(item: Standing["topCommittees"][number]): string {
  return item.rankingMetric === "COMBINED"
    ? t("T-3575", { n: formatScore(item.score * 100) })
    : t("T-3576", { porcentaje: formatShare(item.score) });
}

function gamerValue(item: Standing["topGamer"][number], metric: string | null | undefined): string {
  const activity = { participaciones: item.participations, dias: item.activeDays };
  if (metric !== "POINTS" || item.points === null) return t("T-3455", activity);
  const prize = t(item.points === 1 ? "T-3478" : "T-3479", { n: item.points });
  return t("T-3482", { premio: prize, ...activity });
}

function Board({
  title,
  rows,
  empty = t("T-542"),
}: {
  title: string;
  rows: Place[];
  empty?: string;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-display-md">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-tinta-suave">{empty}</p>
      ) : (
        <ol className="flex list-none flex-col gap-2 p-0">
          {rows.map((row) => (
            <li
              key={`${row.rank}-${row.name}`}
              className="flex items-center gap-3 rounded-xl border border-borde bg-fondo px-3 py-2"
            >
              <Numeral valor={row.rank} className="w-10 text-display-md text-titulo" />
              <span className="flex-1 font-semibold">{row.name}</span>
              <span className="tabular-nums">{row.value}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Los cuatro tableros que quedaron congelados al cerrar los puntos. */
export function StandingBoards({ standing }: { standing: Standing }) {
  const [newcomers, veterans, committees] = tList("T-649");
  const { gamerRankingMetric } = standing.stats;
  const byTotal = (item: { rank: number; name: string; total: number }) => ({
    ...item,
    value: String(item.total),
  });
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Board title={newcomers} rows={standing.topNew.map(byTotal)} />
      <Board title={veterans} rows={standing.topVeteran.map(byTotal)} />
      <Board
        title={committees}
        rows={standing.topCommittees.map((item) => ({ ...item, value: committeeValue(item) }))}
      />
      <Board
        title={t("T-3425")}
        rows={standing.topGamer.map((item) => ({
          ...item,
          value: gamerValue(item, gamerRankingMetric),
        }))}
        empty={t(gamerRankingMetric === null ? "T-3483" : "T-542")}
      />
    </div>
  );
}
