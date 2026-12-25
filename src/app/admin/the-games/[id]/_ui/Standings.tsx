import type { Standings } from "@/modules/competition";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { OperationForm, type PanelContext, Section, Submit, TeamChip } from "./shared";

const STANDING_SCOPES = ["overall", "day1", "day2"] as const;

// Las posiciones de la edición y de cada jornada. Los puntos los calcula el servidor (ADR-089).

export function Posiciones({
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
  const [publicada, oculta] = tList("T-3202");
  const [mostrar, ocultar] = tList("T-3203");
  const columns = tList("T-2852");
  const scopes = tLabels("T-2851", STANDING_SCOPES);
  const selected = STANDING_SCOPES.find((key) => key === scope) ?? "overall";
  return (
    <Section title={tList("T-2805")[6]}>
      <div className="flex flex-col gap-3">
        <p className="max-w-prose">
          {showStandings ? publicada : oculta}{" "}
          <span className="text-tinta-suave">{t("T-3204")}</span>
        </p>
        <div>
          <OperationForm
            context={context}
            operation="standings-visibility"
            hidden={{ visible: showStandings ? "0" : "1" }}
          >
            <Submit variant={showStandings ? "secundario" : "primario"}>
              {showStandings ? ocultar : mostrar}
            </Submit>
          </OperationForm>
        </div>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={tList("T-2805")[6]}>
        {STANDING_SCOPES.map((key) => (
          <Link
            key={key}
            href={`?area=posiciones&alcance=${key}`}
            aria-current={key === selected ? "page" : undefined}
            className={key === selected ? "boton-primario min-h-11" : "boton-secundario min-h-11"}
          >
            {scopes[key]}
          </Link>
        ))}
      </nav>
      <table className="admin-data-table w-full text-left text-sm">
        <caption className="sr-only">{scopes[selected]}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="py-2">
                {column}
              </th>
            ))}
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
