import {
  type ExtraView,
  PODIUM_POINTS,
  podiumTie,
  RUBRIC_MAX_SCORE,
  RUBRIC_MIN_SCORE,
  type TeamRow,
} from "@/modules/competition";
import { ImportarJurado } from "@/modules/competition/components/ImportarJurado";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { importJuryAction } from "../actions";
import {
  activeTeams,
  OperationForm,
  type PanelContext,
  Section,
  Submit,
  TeamChip,
  TeamOptions,
} from "./shared";

// Las competencias extra, por rúbrica o de puntos directos, y los ajustes de puntos (ADR-089).

const LEVEL_ORDER = ["EXCELLENT", "GOOD", "FAIR", "TO_IMPROVE"] as const;

/** La rúbrica de una competencia extra: las notas consolidadas de cada equipo, del 1 al 10. */
function RubricTeams({
  context,
  extra,
  teams,
}: {
  context: PanelContext;
  extra: ExtraView;
  teams: TeamRow[];
}) {
  const rubric = extra.rubric;
  if (!rubric) return null;
  const levels: Readonly<Record<string, string>> = tLabels("T-2895", LEVEL_ORDER);
  return (
    <ul className="m-0 mt-3 flex list-none flex-col divide-y divide-borde p-0">
      {teams.map((team) => {
        const own = rubric.teams.get(team.id);
        const points = extra.totals.get(team.id) ?? 0;
        return (
          <li key={team.id} className="py-3">
            <OperationForm
              context={context}
              operation="rubric-scores"
              hidden={{ extraId: extra.id, teamId: team.id }}
              className="flex flex-col gap-2"
            >
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <TeamChip team={team} />
                <span className="text-sm text-tinta-suave">
                  {own?.total !== null && own?.total !== undefined
                    ? t("T-2896", {
                        total: own.total.toLocaleString("es-CO", { maximumFractionDigits: 1 }),
                        nivel: levels[own.level ?? ""] ?? "",
                        puntos: points,
                      })
                    : t("T-2897")}
                </span>
              </span>
              <span className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
                {rubric.criteria.map((criterion, index) => (
                  <Campo
                    key={criterion.id}
                    id={`rubric-${criterion.id}-${team.id}`}
                    label={t("T-2901", { criterio: criterion.name, peso: criterion.weight })}
                  >
                    <input
                      id={`rubric-${criterion.id}-${team.id}`}
                      name="scores"
                      type="number"
                      min={RUBRIC_MIN_SCORE}
                      max={RUBRIC_MAX_SCORE}
                      step={1}
                      required
                      inputMode="numeric"
                      className={inputClass}
                      defaultValue={own?.scores[index] ?? ""}
                    />
                  </Campo>
                ))}
                <Submit>{t("T-253")}</Submit>
              </span>
            </OperationForm>
          </li>
        );
      })}
    </ul>
  );
}

type Jury = NonNullable<ExtraView["jury"]>;

/** El orden que dan las notas de los jurados, con el promedio de cada criterio. */
function JuryRanking({ jury, teams }: { jury: Jury; teams: TeamRow[] }) {
  return (
    <AdminTableRegion label={t("T-3180")}>
      <table className="w-full min-w-[44rem] border-collapse text-sm">
        <caption className="mb-2 text-left font-semibold">{t("T-3180")}</caption>
        <thead>
          <tr className="border-b border-borde text-left">
            {tList("T-3175").map((column) => (
              <th key={column} scope="col" className="px-2 py-1 font-semibold">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {jury.ranking.map((row) => (
            <JuryRankingRow
              key={row.teamId}
              row={row}
              team={teams.find((team) => team.id === row.teamId)}
            />
          ))}
        </tbody>
      </table>
    </AdminTableRegion>
  );
}

function JuryRankingRow({
  row,
  team,
}: {
  row: Jury["ranking"][number];
  team: TeamRow | undefined;
}) {
  const levels: Readonly<Record<string, string>> = tLabels("T-2895", LEVEL_ORDER);
  const decimal = (value: number, digits: number) =>
    value.toLocaleString("es-CO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const podium = row.rank === null ? undefined : PODIUM_POINTS[row.rank - 1];
  return (
    <tr className="border-b border-borde align-top">
      <td className="whitespace-nowrap px-2 py-1 tabular-nums">
        {row.rank ?? "—"}
        {row.tied ? (
          <span className="ml-1 rounded-full bg-oe-yellow-soft px-2 text-xs font-semibold text-oe-navy">
            {t("T-3176")}
          </span>
        ) : null}
      </td>
      <th scope="row" className="whitespace-nowrap px-2 py-1 text-left font-normal">
        {team ? `${team.number} ${team.name}` : ""}
        {podium !== undefined ? (
          <span className="ml-1 block text-xs font-semibold">
            {t("T-3177", { puntos: podium.toLocaleString("es-CO") })}
          </span>
        ) : null}
      </th>
      {(row.averages ?? [null, null, null, null, null]).map((value, index) => (
        <td
          // biome-ignore lint/suspicious/noArrayIndexKey: los criterios van en orden fijo.
          key={index}
          className="px-2 py-1 tabular-nums"
        >
          {value === null ? "—" : decimal(value, 1)}
        </td>
      ))}
      <td className="whitespace-nowrap px-2 py-1 font-semibold tabular-nums">
        {row.total === null ? "—" : decimal(row.total, 2)}
      </td>
      <td className="whitespace-nowrap px-2 py-1">{row.level ? (levels[row.level] ?? "") : "—"}</td>
      <td className="px-2 py-1 tabular-nums">{row.judges}</td>
    </tr>
  );
}

/** Las notas de los jurados de una extra de puntos directos y el orden que dan (ADR-103). Las notas
 *  no dan puntos: el podio lo pone la Dirección en los puntos de la extra, abajo. */
function JuryBlock({
  context,
  extra,
  teams,
}: {
  context: PanelContext;
  extra: ExtraView;
  teams: TeamRow[];
}) {
  const jury = extra.jury;
  return (
    <details className="mt-3 rounded-xl border border-borde p-3" open={jury !== null}>
      <summary className="cursor-pointer font-semibold">{t("T-3163")}</summary>
      <div className="mt-3 flex flex-col gap-4">
        <ImportarJurado
          competitionId={context.competitionId}
          extraId={extra.id}
          action={importJuryAction}
          labels={{
            help: t("T-3164"),
            judge: t("T-3165"),
            sheet: t("T-3166"),
            submit: t("T-3167"),
            pending: t("T-3020"),
            blocked: t("T-2924"),
            more: t("T-2922"),
          }}
        />
        {jury ? (
          <>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {jury.judges.map((judge) => (
                <li key={judge.name} className="flex flex-wrap items-center gap-2">
                  <span>{t("T-3174", { jurado: judge.name, equipos: judge.teams })}</span>
                  <OperationForm
                    context={context}
                    operation="remove-jury"
                    hidden={{ extraId: extra.id, judge: judge.name }}
                  >
                    <Submit>
                      <span aria-hidden="true">{t("T-2830")}</span>
                      <span className="sr-only">{t("T-3158", { nombre: judge.name })}</span>
                    </Submit>
                  </OperationForm>
                </li>
              ))}
            </ul>
            {podiumTie(jury.ranking) ? (
              <output className="block font-semibold text-oe-orange">{t("T-3178")}</output>
            ) : null}
            <JuryRanking jury={jury} teams={teams} />
          </>
        ) : (
          <p className="text-tinta-suave">{t("T-3179")}</p>
        )}
      </div>
    </details>
  );
}

function DirectPoints({
  context,
  extra,
  teams,
}: {
  context: PanelContext;
  extra: ExtraView;
  teams: TeamRow[];
}) {
  return (
    <ul className="m-0 mt-3 flex list-none flex-col divide-y divide-borde p-0">
      {teams.map((team) => (
        <li key={team.id} className="py-2">
          <OperationForm
            context={context}
            operation="extra-points"
            hidden={{ extraId: extra.id, teamId: team.id }}
            className="flex flex-wrap items-end gap-3"
          >
            <span className="min-w-48">
              <TeamChip team={team} />
            </span>
            <Campo id={`extra-${extra.id}-${team.id}`} label={t("T-2856")}>
              <input
                id={`extra-${extra.id}-${team.id}`}
                name="total"
                type="number"
                className={`${inputClass} w-32`}
                defaultValue={extra.totals.get(team.id) ?? 0}
              />
            </Campo>
            <Submit>{t("T-253")}</Submit>
          </OperationForm>
        </li>
      ))}
    </ul>
  );
}

function DaySelect({ id, className }: { id: string; className: string }) {
  return (
    <select id={id} name="day" className={className}>
      <option value="1">1</option>
      <option value="2">2</option>
    </select>
  );
}

export function Extras({
  context,
  extras,
  teams,
  ledger,
}: {
  context: PanelContext;
  extras: ExtraView[];
  teams: TeamRow[];
  ledger: Array<{
    id: string;
    teamNumber: number;
    teamName: string;
    day: number;
    kind: string;
    points: number;
    reason: string;
    createdAt: Date;
  }>;
}) {
  const [nombre, jornada] = tList("T-2855");
  const [equipo, dia, puntos, motivo] = tList("T-2858");
  const active = activeTeams(teams);
  return (
    <Section title={tList("T-2805")[7]}>
      {extras.map((extra) => (
        <details key={extra.id} className="rounded-xl border border-borde bg-fondo p-4">
          <summary className="cursor-pointer font-semibold">
            {extra.name} · {t("T-2825", { dia: extra.day })}
          </summary>
          {extra.rubric ? (
            <RubricTeams context={context} extra={extra} teams={active} />
          ) : (
            <>
              <JuryBlock context={context} extra={extra} teams={active} />
              <DirectPoints context={context} extra={extra} teams={active} />
            </>
          )}
        </details>
      ))}
      <OperationForm
        context={context}
        operation="create-extra"
        className="flex flex-wrap items-end gap-3"
      >
        <Campo id="extra-name" label={nombre}>
          <input id="extra-name" name="name" required maxLength={80} className={inputClass} />
        </Campo>
        <Campo id="extra-day" label={jornada}>
          <DaySelect id="extra-day" className={`${inputClass} w-28`} />
        </Campo>
        <Campo id="extra-kind" label={t("T-2900")}>
          <select id="extra-kind" name="kind" className={inputClass}>
            <option value="DIRECT">{tList("T-2894")[0]}</option>
            <option value="THE_CHALLENGE_RUBRIC">{tList("T-2894")[1]}</option>
          </select>
        </Campo>
        <Submit variant="primario">{t("T-2854")}</Submit>
      </OperationForm>

      <h3 className="text-titulo-md">{t("T-2857")}</h3>
      <OperationForm
        context={context}
        operation="adjustment"
        className="grid max-w-3xl grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_6rem_8rem_1fr_auto]"
      >
        <Campo id="adj-team" label={equipo}>
          <select id="adj-team" name="teamId" required className={inputClass}>
            <TeamOptions teams={active} />
          </select>
        </Campo>
        <Campo id="adj-day" label={dia}>
          <DaySelect id="adj-day" className={inputClass} />
        </Campo>
        <Campo id="adj-points" label={puntos}>
          <input id="adj-points" name="points" type="number" required className={inputClass} />
        </Campo>
        <Campo id="adj-reason" label={motivo}>
          <input id="adj-reason" name="reason" required maxLength={200} className={inputClass} />
        </Campo>
        <Submit variant="primario">{t("T-253")}</Submit>
      </OperationForm>

      <details>
        <summary className="cursor-pointer font-semibold">{t("T-2859")}</summary>
        <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-sm">
          {ledger.map((entry) => (
            <li key={entry.id} className="border-t border-borde py-1">
              {formatDateTime(entry.createdAt)} · {entry.teamNumber} {entry.teamName} ·{" "}
              {t("T-2825", { dia: entry.day })} ·{" "}
              <span className="font-semibold tabular-nums">
                {entry.points > 0 ? `+${entry.points}` : entry.points}
              </span>
              {entry.reason ? ` · ${entry.reason}` : ""}
            </li>
          ))}
        </ul>
      </details>
    </Section>
  );
}
