import type { MatchupView, RotationView } from "@/modules/competition";
import { t, tList } from "@/shared/copy";
import {
  OperationForm,
  OUTCOME_BUTTON_ORDER,
  outcomeInline,
  outcomeLabel,
  type PanelContext,
  RotationClock,
  Section,
  Submit,
  TeamChip,
} from "./shared";

// La mesa de control de resultados (ADR-089): la rotación en juego y lo que quedó pendiente.

function ResultButtons({ context, matchup }: { context: PanelContext; matchup: MatchupView }) {
  return (
    <div className="flex flex-wrap gap-2">
      {OUTCOME_BUTTON_ORDER.map((outcome) => (
        <OperationForm
          key={outcome}
          context={context}
          operation="record-result"
          hidden={{ matchupId: matchup.id, outcome }}
        >
          <Submit variant={matchup.outcome === outcome ? "primario" : "secundario"}>
            {outcomeLabel(matchup, outcome)}
          </Submit>
        </OperationForm>
      ))}
      {matchup.outcome ? (
        <OperationForm context={context} operation="void-result" hidden={{ matchupId: matchup.id }}>
          <Submit variant="calido">{t("T-2848")}</Submit>
        </OperationForm>
      ) : null}
    </div>
  );
}

function MatchupRow({ context, matchup }: { context: PanelContext; matchup: MatchupView }) {
  return (
    <li className="flex flex-col gap-2 border-t border-borde py-3">
      <span className="text-sm text-tinta-suave">
        {matchup.base.name}
        {matchup.base.kind === "MACRO" ? ` · ${tList("T-2824")[1]}` : ""}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <TeamChip team={matchup.teamA} />
        <span aria-hidden="true">·</span>
        <TeamChip team={matchup.teamB} />
      </span>
      <ResultButtons context={context} matchup={matchup} />
      <OfficialResult matchup={matchup} />
    </li>
  );
}

/** Con poderes (ADR-098), el resultado de la cancha y el oficial, con los puntos de cada equipo. */
function OfficialResult({ matchup }: { matchup: MatchupView }) {
  const detail = matchup.powerDetail;
  if (!detail) return null;
  const outcomes = t("T-3112", {
    cancha: outcomeInline(matchup, detail.sporting),
    oficial: outcomeInline(matchup, detail.official),
  });
  const points = (value: number) => value.toLocaleString("es-CO");
  return (
    <p className="text-sm">
      {outcomes} ·{" "}
      {t("T-3114", { equipo: matchup.teamA.name, total: points(detail.teams.A.total) })} ·{" "}
      {t("T-3114", { equipo: matchup.teamB.name, total: points(detail.teams.B.total) })}
    </p>
  );
}

export function Resultados({
  context,
  current,
  pending,
  serverNow,
}: {
  context: PanelContext;
  current: RotationView | null;
  pending: MatchupView[];
  serverNow: string;
}) {
  return (
    <Section title={t("T-2845")}>
      {current ? (
        <>
          <div className="flex flex-wrap items-baseline gap-4">
            <h3 className="text-titulo-md">
              {t("T-2837", { n: current.number, dia: current.day })}
            </h3>
            {current.endsAt ? (
              <RotationClock
                endsAt={current.endsAt}
                serverNow={serverNow}
                className="font-semibold"
              />
            ) : null}
          </div>
          <ul className="m-0 flex list-none flex-col p-0">
            {current.matchups.map((matchup) => (
              <MatchupRow key={matchup.id} context={context} matchup={matchup} />
            ))}
          </ul>
        </>
      ) : (
        <p className="text-tinta-suave">{t("T-2850")}</p>
      )}
      {pending.length > 0 ? (
        <>
          <h3 className="text-titulo-md">{t("T-2849")}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {pending.map((matchup) => (
              <MatchupRow key={matchup.id} context={context} matchup={matchup} />
            ))}
          </ul>
        </>
      ) : null}
    </Section>
  );
}
