import { SelectField } from "@/app/admin/_kit/fields";
import {
  type BaseRow,
  type MatchupView,
  type RotationSummary,
  type RotationView,
  SCHEDULE_ISSUE_KINDS,
  type ScheduleReport,
  type TeamRow,
} from "@/modules/competition";
import { ImportDay } from "@/modules/competition/components/ImportDay";
import { AdminCheckbox, AdminField, adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { namedOptions } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { importDayAction } from "../actions";
import {
  activeTeams,
  OperationForm,
  type PanelContext,
  RotationClock,
  Section,
  Submit,
  teamOptions,
} from "./shared";

// Calendario y rotaciones (ADR-089): la rotación en juego, las dos jornadas y los problemas del cruce.

function importLabels(day: 1 | 2) {
  const [sheet, minutes] = tList("T-2904");
  return {
    title: t("T-2902", { dia: day }),
    help: t("T-2903"),
    sheet,
    minutes,
    submit: t("T-2905", { dia: day }),
    pending: t("T-2906"),
    confirm: t("T-2907"),
    blocked: t("T-2924"),
    warned: t("T-2925"),
    more: t("T-2922"),
  };
}

const ROTATION_STATUSES = ["PENDING", "ACTIVE", "CLOSED"] as const;

/** La rotación en juego: su reloj, los ajustes de tiempo y el cierre. */
function ActiveRotation({
  context,
  rotation,
  endsAt,
  serverNow,
}: {
  context: PanelContext;
  rotation: RotationSummary;
  endsAt: Date;
  serverNow: string;
}) {
  const clock = tList("T-2836");
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border-2 border-titulo p-4">
      <div className="flex flex-col">
        <span className="font-semibold">
          {t("T-2837", { n: rotation.number, dia: rotation.day })}
        </span>
        <RotationClock endsAt={endsAt} serverNow={serverNow} className="text-display-md" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[60, 300, -60].map((delta, index) => (
          <OperationForm
            key={delta}
            context={context}
            operation="adjust-timer"
            hidden={{ rotationId: rotation.id, deltaSeconds: String(delta) }}
          >
            <Submit>{clock[index]}</Submit>
          </OperationForm>
        ))}
        <OperationForm
          context={context}
          operation="close-rotation"
          hidden={{ rotationId: rotation.id }}
        >
          <Submit>{tList("T-2835")[1]}</Submit>
        </OperationForm>
      </div>
    </div>
  );
}

/** Una jornada sin rotaciones: generarla o cargarla desde la hoja. */
function EmptyDay({
  context,
  day,
  baseCount,
}: {
  context: PanelContext;
  day: 1 | 2;
  baseCount: number;
}) {
  const [rotationsLabel, minutesLabel] = tList("T-2832");
  return (
    <>
      <OperationForm
        context={context}
        operation="generate-day"
        hidden={{ day: String(day) }}
        className="flex flex-wrap items-end gap-3"
      >
        <AdminField id={`rot-${day}`} label={rotationsLabel}>
          <input
            id={`rot-${day}`}
            name="rotations"
            type="number"
            min={1}
            max={99}
            required
            className={`${adminFieldClass} w-28`}
            defaultValue={baseCount || ""}
          />
        </AdminField>
        <AdminField id={`min-${day}`} label={minutesLabel}>
          <input
            id={`min-${day}`}
            name="plannedMinutes"
            type="number"
            min={1}
            max={240}
            required
            className={`${adminFieldClass} w-28`}
          />
        </AdminField>
        <Submit variant="primario">{t("T-2831", { dia: day })}</Submit>
      </OperationForm>
      <ImportDay
        competitionId={context.competitionId}
        day={day}
        action={importDayAction}
        labels={importLabels(day)}
      />
    </>
  );
}

function DayRotations({
  context,
  day,
  rotations,
  canStart,
}: {
  context: PanelContext;
  day: 1 | 2;
  rotations: RotationSummary[];
  canStart: boolean;
}) {
  const [startLabel, , reopenLabel] = tList("T-2835");
  const statusLabels = tLabels("T-2834", ROTATION_STATUSES);
  return (
    <>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {rotations.map((rotation) => (
          <li key={rotation.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span>
              <span className="font-semibold">
                {t("T-2837", { n: rotation.number, dia: rotation.day })}
              </span>
              <span className="text-tinta-suave">
                {" · "}
                {statusLabels[rotation.status] ?? rotation.status}
                {" · "}
                {t("T-2838", {
                  resultados: rotation.resultCount,
                  enfrentamientos: rotation.matchupCount,
                })}
                {rotation.startsAt ? ` · ${formatDateTime(rotation.startsAt)}` : ""}
              </span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Link className="text-sm underline" href={`?area=rotaciones&rotacion=${rotation.id}`}>
                {t("T-2839")}
              </Link>
              {canStart ? (
                <OperationForm
                  context={context}
                  operation="start-rotation"
                  hidden={{ rotationId: rotation.id }}
                >
                  <Submit>{rotation.status === "CLOSED" ? reopenLabel : startLabel}</Submit>
                </OperationForm>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {rotations.every(
        (rotation) => rotation.status === "PENDING" && rotation.resultCount === 0,
      ) ? (
        <OperationForm context={context} operation="delete-day" hidden={{ day: String(day) }}>
          <Submit>{t("T-2833", { dia: day })}</Submit>
        </OperationForm>
      ) : null}
    </>
  );
}

type ScheduleProblem = ScheduleReport["errors"][number];

function ProblemList({
  problems,
  describe,
}: {
  problems: ScheduleProblem[];
  describe: (problem: ScheduleProblem) => string;
}) {
  return (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
      {problems.map((problem) => (
        <li key={JSON.stringify(problem)}>{describe(problem)}</li>
      ))}
    </ul>
  );
}

/** Los errores y las advertencias del calendario, con los nombres de los equipos y las bases. */
function ScheduleProblems({
  report,
  bases,
  teams,
}: {
  report: ScheduleReport;
  bases: BaseRow[];
  teams: TeamRow[];
}) {
  const [errorsTitle, warningsTitle] = tList("T-2840");
  const issueLabels = tLabels("T-2841", SCHEDULE_ISSUE_KINDS);
  const teamName = (id: string) => {
    const team = teams.find((item) => item.id === id);
    return team ? `${team.number} ${team.name}` : id;
  };
  const baseName = (id: string) => bases.find((item) => item.id === id)?.name ?? id;
  const describe = (issue: ScheduleProblem) => {
    const label = issueLabels[issue.kind] ?? issue.kind;
    if ("teamAId" in issue)
      return `${label}: ${teamName(issue.teamAId)} · ${teamName(issue.teamBId)}`;
    const parts = [
      "rotation" in issue ? t("T-2837", { n: issue.rotation, dia: issue.day }) : null,
      "teamId" in issue ? teamName(issue.teamId) : null,
      "baseId" in issue ? baseName(issue.baseId) : null,
    ].filter(Boolean);
    return `${label}: ${parts.join(" · ")}`;
  };
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-titulo-md">{errorsTitle}</h3>
      {report.errors.length === 0 ? (
        <p>{t("T-2843")}</p>
      ) : (
        <ProblemList problems={report.errors} describe={describe} />
      )}
      {report.warnings.length > 0 ? (
        <details>
          <summary className="cursor-pointer font-semibold">
            {warningsTitle} ({report.warnings.length})
          </summary>
          <ProblemList problems={report.warnings.slice(0, 200)} describe={describe} />
        </details>
      ) : null}
    </div>
  );
}

export function Rotations({
  context,
  rotations,
  selected,
  report,
  bases,
  teams,
  serverNow,
}: {
  context: PanelContext;
  rotations: RotationSummary[];
  selected: RotationView | null;
  report: ScheduleReport;
  bases: BaseRow[];
  teams: TeamRow[];
  serverNow: string;
}) {
  const active = rotations.find((rotation) => rotation.status === "ACTIVE");
  return (
    <Section title={tList("T-2805")[4]}>
      {active?.endsAt ? (
        <ActiveRotation
          context={context}
          rotation={active}
          endsAt={active.endsAt}
          serverNow={serverNow}
        />
      ) : null}
      <OperationForm context={context} operation="advance-rotation">
        <Submit variant="primario">{tList("T-2835")[3]}</Submit>
      </OperationForm>

      {([1, 2] as const).map((day) => {
        const dayRotations = rotations.filter((rotation) => rotation.day === day);
        return (
          <div key={day} className="flex flex-col gap-3">
            <h3 className="text-titulo-md">{t("T-2825", { dia: day })}</h3>
            {dayRotations.length === 0 ? (
              <EmptyDay
                context={context}
                day={day}
                baseCount={bases.filter((base) => base.day === day).length}
              />
            ) : (
              <DayRotations
                context={context}
                day={day}
                rotations={dayRotations}
                canStart={!active}
              />
            )}
          </div>
        );
      })}

      {selected ? (
        <MatchupEditor context={context} rotation={selected} bases={bases} teams={teams} />
      ) : null}

      <ScheduleProblems report={report} bases={bases} teams={teams} />
    </Section>
  );
}

const matchupLabel = (matchup: MatchupView) =>
  `${matchup.base.name}: ${t("T-2883", { a: matchup.teamA.name, b: matchup.teamB.name })}`;

function MatchupSelect({
  id,
  name,
  label,
  rotation,
}: {
  id: string;
  name: string;
  label: string;
  rotation: RotationView;
}) {
  return (
    <SelectField
      id={id}
      label={label}
      name={name}
      required
      options={rotation.matchups.map((matchup) => ({
        value: matchup.id,
        label: matchupLabel(matchup),
      }))}
    />
  );
}

function MatchupEditor({
  context,
  rotation,
  bases,
  teams,
}: {
  context: PanelContext;
  rotation: RotationView;
  bases: BaseRow[];
  teams: TeamRow[];
}) {
  const [matchupFieldLabel, otherMatchupLabel, baseLabel, teamALabel, teamBLabel] = tList("T-2886");
  const dayBases = bases.filter((item) => item.day === rotation.day);
  const active = activeTeams(teams);
  const back = { rotationId: rotation.id, "back-rotation": rotation.id };
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-borde bg-fondo p-4">
      <h3 className="text-titulo-md">{t("T-2837", { n: rotation.number, dia: rotation.day })}</h3>
      <ul className="m-0 grid list-none grid-cols-1 gap-1 p-0 text-sm sm:grid-cols-2">
        {rotation.matchups.map((matchup) => (
          <li key={matchup.id}>{matchupLabel(matchup)}</li>
        ))}
      </ul>
      <OperationForm
        context={context}
        operation="swap-bases"
        hidden={back}
        className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
      >
        <MatchupSelect id="swap-a" name="matchupId" label={matchupFieldLabel} rotation={rotation} />
        <MatchupSelect
          id="swap-b"
          name="otherMatchupId"
          label={otherMatchupLabel}
          rotation={rotation}
        />
        <div className="flex flex-col gap-2">
          <AdminCheckbox id="swap-confirm" name="confirmWarnings" label={t("T-2842")} />
          <Submit>{t("T-2884")}</Submit>
        </div>
      </OperationForm>
      <OperationForm
        context={context}
        operation="edit-matchup"
        hidden={back}
        className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]"
      >
        <MatchupSelect
          id="edit-matchup"
          name="matchupId"
          label={matchupFieldLabel}
          rotation={rotation}
        />
        <SelectField
          id="edit-base"
          label={baseLabel}
          name="baseId"
          blank="—"
          options={namedOptions(dayBases)}
        />
        {(["teamAId", "teamBId"] as const).map((name, index) => (
          <SelectField
            key={name}
            id={`edit-${name}`}
            label={index === 0 ? teamALabel : teamBLabel}
            name={name}
            blank="—"
            options={teamOptions(active)}
          />
        ))}
        <div className="flex flex-col gap-2">
          <AdminCheckbox id="edit-confirm" name="confirmWarnings" label={t("T-2842")} />
          <Submit>{t("T-2885")}</Submit>
        </div>
      </OperationForm>
    </div>
  );
}
