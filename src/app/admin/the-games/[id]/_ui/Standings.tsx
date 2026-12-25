import { HeadCells } from "@/app/admin/_kit/table";
import type { CompetitionRow, Standings } from "@/modules/competition";
import { LiveStandings } from "@/modules/competition/components/LiveStandings";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { type PanelContext, Section, TeamChip, ViewLinks, VisibilityForm } from "./shared";

const STANDING_SCOPES = ["overall", "day1", "day2"] as const;

// Las posiciones de la edición y de cada jornada. Los puntos los calcula el servidor (ADR-089).

export function StandingsPanel({
  context,
  standings,
  scope,
  showStandings,
}: {
  context: PanelContext;
  standings: Standings;
  scope: string;
  showStandings: boolean;
}) {
  const [publishedNotice, hiddenNotice] = tList("T-3202");
  const scopes = tLabels("T-2851", STANDING_SCOPES);
  const selected = STANDING_SCOPES.find((key) => key === scope) ?? "overall";
  return (
    <Section title={tList("T-2805")[6]}>
      <div className="flex flex-col gap-3">
        <p className="max-w-prose">
          {showStandings ? publishedNotice : hiddenNotice}{" "}
          <span className="text-tinta-suave">{t("T-3204")}</span>
        </p>
        <div>
          <VisibilityForm
            context={context}
            operation="standings-visibility"
            visible={showStandings}
            labels={tList("T-3203")}
          />
        </div>
      </div>
      <ViewLinks
        label={tList("T-2805")[6]}
        views={STANDING_SCOPES.map((key) => ({
          href: `?area=posiciones&alcance=${key}`,
          label: scopes[key],
          current: key === selected,
        }))}
      />
      <table className="admin-data-table w-full text-left text-sm">
        <caption className="sr-only">{scopes[selected]}</caption>
        <thead>
          <tr>
            <HeadCells columns={tList("T-2852")} look="bare" />
          </tr>
        </thead>
        <tbody>
          {standings[selected].map((row) => (
            <tr key={row.teamId} className="border-t border-borde">
              <td className="py-2 tabular-nums">{row.rank}</td>
              <td className="py-2">
                <TeamChip team={row} />
              </td>
              <td className="py-2 font-semibold tabular-nums">{row.points}</td>
              <td className="py-2 tabular-nums">{row.played}</td>
              <td className="py-2 tabular-nums">{row.wins}</td>
              <td className="py-2 tabular-nums">{row.draws}</td>
              <td className="py-2 tabular-nums">{row.losses}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** La sala de operación (ADR-181): la tabla general en vivo y el proyector a un clic. */
export function OperationsRoom({
  competition,
  standings,
}: {
  competition: CompetitionRow;
  standings: Standings;
}) {
  const [title, hiddenNotice] = tList("T-5006");
  const [pointsUnit, noTeams] = tList("T-5004");
  return (
    <section aria-labelledby="sala-de-operacion" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sala-de-operacion" className="text-display-md">
          {title}
        </h2>
        <Link
          href={`/presentar/the-games/${competition.id}`}
          target="_blank"
          className="boton-secundario min-h-11 px-4 py-2 text-sm"
        >
          {t("T-5005")}
        </Link>
      </div>
      {competition.showStandings ? null : (
        <p className="text-sm text-tinta-suave">{hiddenNotice}</p>
      )}
      <LiveStandings
        url={`/api/the-games/${competition.id}/vivo`}
        initial={standings.overall}
        labels={{ points: pointsUnit, empty: noTeams }}
      />
    </section>
  );
}
