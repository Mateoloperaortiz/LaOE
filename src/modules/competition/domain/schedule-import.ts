import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { CommandContext } from "@/db/tx";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  competitionBase,
  competitionMatchup,
  competitionRotation,
  competitionTeam,
} from "../schema";
import type { CompetitionActor } from "./access";
import type { CaptainsTeam } from "./captains-pure";
import { dayField, openCompetition, sheetTeams } from "./command-scope";
import { dayRotations, scheduleOf } from "./day-schedule";
import {
  MAX_SHEET_LENGTH,
  namedBases,
  parseScheduleSheet,
  type ScheduleSheet,
  type SheetProblem,
  teamKey,
} from "./schedule-import-pure";
import {
  type Day,
  newIssues,
  SCHEDULE_ISSUE_KINDS,
  type ScheduleIssue,
  type ScheduleRotation,
  validateSchedule,
} from "./schedule-pure";

// Importar el calendario de una jornada desde la hoja de la OE (ADR-094). La hoja la lee
// schedule-import-pure; aquí se resuelven los equipos y las bases de la competencia, se pasa por el
// validador (ADR-089, ADR-093) y se guarda todo en la misma transacción, o nada.

const MAX_TEAM_NUMBER = 99;

const importDayInputSchema = z.object({
  day: dayField,
  plannedMinutes: z.coerce.number().int().min(1).max(240),
  text: z.string().max(MAX_SHEET_LENGTH),
  confirmWarnings: z.boolean().default(false),
});
type ImportDayInput = z.input<typeof importDayInputSchema>;

export interface ImportDayResult {
  saved: boolean;
  /** Bloquean: no se guardó nada. */
  errors: string[];
  /** Advertencias nuevas del validador, que hay que confirmar. */
  warnings: string[];
  rotations: number;
  matchups: number;
  teamsCreated: number;
  basesCreated: number;
}

function describeProblem(problem: SheetProblem): string {
  switch (problem.kind) {
    case "COLUMNS":
      return t("T-2909", { linea: problem.line });
    case "ROTATION":
      return t("T-2910", { linea: problem.line });
    case "BASE":
      return t("T-2911", { linea: problem.line });
    case "SELF_MATCH":
      return t("T-2912", { linea: problem.line, equipo: problem.team });
    case "TEAM_TWICE":
      return t("T-2913", { linea: problem.line, equipo: problem.team, n: problem.rotation });
    case "BASE_TWICE":
      return t("T-2914", { linea: problem.line, base: problem.base, n: problem.rotation });
    case "MISSING_ROTATION":
      return t("T-2915", { n: problem.rotation });
    case "EMPTY":
      return t("T-2916");
  }
}

function blocked(errors: string[], warnings: string[] = []): ImportDayResult {
  return {
    saved: false,
    errors,
    warnings,
    rotations: 0,
    matchups: 0,
    teamsCreated: 0,
    basesCreated: 0,
  };
}

interface NewTeam {
  tempId: string;
  number: number;
  name: string;
}

interface DayBase {
  id: string;
  orderIndex: number;
  name: string;
}

interface NewBase {
  tempId: string;
  orderIndex: number;
  name: string;
}

/** Qué equipo de la competencia es cada nombre de la hoja. Sin equipos, se crean todos, con un id
 *  provisional hasta guardarlos. */
function matchTeams(named: ScheduleSheet["teams"], teams: readonly CaptainsTeam[]) {
  if (teams.length === 0) {
    const created = named.map(({ key, name }, index) => ({
      key,
      tempId: `nuevo-equipo-${index + 1}`,
      number: index + 1,
      name,
    }));
    return { ids: new Map(created.map((team) => [team.key, team.tempId])), created, errors: [] };
  }
  const ids = new Map(teams.map((team) => [teamKey(team.name), team.id]));
  const errors = named
    .filter(({ key }) => !ids.has(key))
    .map(({ name }) => t("T-2917", { nombre: name }));
  return { ids, created: [], errors };
}

/** Qué base de la jornada es cada número de la hoja: la que se llama «Base N» y, si no, la del puesto
 *  N. Sin bases, se crean, como los equipos. */
function matchBases(numbers: readonly number[], day: Day, bases: readonly DayBase[]) {
  if (bases.length === 0) {
    const created = numbers.map((number) => ({
      number,
      tempId: `nueva-base-${number}`,
      orderIndex: number - 1,
      name: t("T-2920", { n: number }),
    }));
    return { ids: new Map(created.map((base) => [base.number, base.tempId])), created, errors: [] };
  }
  const ids = new Map([
    ...bases.map((base) => [base.orderIndex + 1, base.id] as const),
    ...[...namedBases(bases)].map(([number, base]) => [number, base.id] as const),
  ]);
  const errors = numbers
    .filter((number) => !ids.has(number))
    .map((number) => t("T-2918", { dia: day, base: number }));
  return { ids, created: [], errors };
}

/** La hoja con los ids de la competencia: las rotaciones que propone, lo que hay que crear y el nombre
 *  de cada equipo y base. */
function resolveSheet(
  sheet: ScheduleSheet,
  day: Day,
  teams: readonly CaptainsTeam[],
  dayBases: readonly DayBase[],
) {
  const teamMatch = matchTeams(sheet.teams, teams);
  const baseMatch = matchBases(sheet.bases, day, dayBases);
  const newTeams: NewTeam[] = teamMatch.created;
  const newBases: NewBase[] = baseMatch.created;
  return {
    errors: [...teamMatch.errors, ...baseMatch.errors],
    rotations: sheet.rotations.map(
      (matchups, index): ScheduleRotation => ({
        day,
        number: sheet.firstRotation + index,
        matchups: matchups.map((matchup) => ({
          baseId: baseMatch.ids.get(matchup.base) ?? "",
          teamAId: teamMatch.ids.get(matchup.a) ?? "",
          teamBId: teamMatch.ids.get(matchup.b) ?? "",
        })),
      }),
    ),
    newTeams,
    newBases,
    names: new Map([
      ...teams.map((team) => [team.id, `${team.number} ${team.name}`] as const),
      ...newTeams.map((team) => [team.tempId, `${team.number} ${team.name}`] as const),
      ...dayBases.map((base) => [base.id, base.name] as const),
      ...newBases.map((base) => [base.tempId, base.name] as const),
    ]),
  };
}

/** Un problema del validador con los nombres de los equipos y las bases. */
function describeIssue(issue: ScheduleIssue, names: ReadonlyMap<string, string>): string {
  const label = tLabels("T-2841", SCHEDULE_ISSUE_KINDS)[issue.kind] ?? issue.kind;
  const nameOf = (id: string) => names.get(id) ?? id;
  if ("teamAId" in issue) return `${label}: ${nameOf(issue.teamAId)} · ${nameOf(issue.teamBId)}`;
  const parts = [
    "rotation" in issue ? t("T-2837", { n: issue.rotation, dia: issue.day }) : null,
    "teamId" in issue ? nameOf(issue.teamId) : null,
    "baseId" in issue ? nameOf(issue.baseId) : null,
  ].filter(Boolean);
  return `${label}: ${parts.join(" · ")}`;
}

/** Guarda los equipos nuevos y devuelve el id de cada id provisional. */
async function insertTeams(
  ctx: CommandContext,
  competitionId: string,
  teams: readonly NewTeam[],
): Promise<Array<[string, string]>> {
  if (teams.length === 0) return [];
  const inserted = await ctx.tx
    .insert(competitionTeam)
    .values(teams.map(({ number, name }) => ({ competitionId, number, name })))
    .returning({ id: competitionTeam.id, number: competitionTeam.number });
  const ids: Array<[string, string]> = [];
  for (const { tempId, number, name } of teams) {
    const row = inserted.find((item) => item.number === number);
    if (!row) throw new Error("team insert");
    ids.push([tempId, row.id]);
    await ctx.audit({
      action: "competition.team.create",
      entityType: "competition_team",
      entityId: row.id,
      after: { number, name, color: null, submissionId: null },
    });
  }
  return ids;
}

/** Guarda las bases nuevas y devuelve el id de cada id provisional. */
async function insertBases(
  ctx: CommandContext,
  competitionId: string,
  day: Day,
  bases: readonly NewBase[],
): Promise<Array<[string, string]>> {
  if (bases.length === 0) return [];
  const inserted = await ctx.tx
    .insert(competitionBase)
    .values(bases.map(({ orderIndex, name }) => ({ competitionId, day, orderIndex, name })))
    .returning({ id: competitionBase.id, orderIndex: competitionBase.orderIndex });
  const ids: Array<[string, string]> = [];
  for (const { tempId, orderIndex, name } of bases) {
    const row = inserted.find((item) => item.orderIndex === orderIndex);
    if (!row) throw new Error("base insert");
    ids.push([tempId, row.id]);
    await ctx.audit({
      action: "competition.base.create",
      entityType: "competition_base",
      entityId: row.id,
      after: { day, orderIndex, name, kind: "NORMAL", location: null },
    });
  }
  return ids;
}

/** Guarda las rotaciones con sus enfrentamientos y devuelve cuántos quedaron. */
async function insertRotations(
  ctx: CommandContext,
  competitionId: string,
  proposed: readonly ScheduleRotation[],
  plannedSeconds: number,
  realIds: ReadonlyMap<string, string>,
): Promise<number> {
  const rotations = await ctx.tx
    .insert(competitionRotation)
    .values(proposed.map(({ day, number }) => ({ competitionId, day, number, plannedSeconds })))
    .returning({ id: competitionRotation.id, number: competitionRotation.number });
  const realId = (id: string) => realIds.get(id) ?? id;
  const matchups = proposed.flatMap((rotation) => {
    const row = rotations.find((item) => item.number === rotation.number);
    if (!row) throw new Error("rotation insert");
    return rotation.matchups.map((matchup) => ({
      rotationId: row.id,
      baseId: realId(matchup.baseId),
      teamAId: realId(matchup.teamAId),
      teamBId: realId(matchup.teamBId),
      source: "MANUAL" as const,
    }));
  });
  if (matchups.length > 0) await ctx.tx.insert(competitionMatchup).values(matchups);
  return matchups.length;
}

/** Importa una jornada sin rotaciones. Crea los equipos si la competencia no tiene, y las bases si la
 *  jornada no tiene; si ya los hay, la hoja tiene que usar los existentes. */
export async function importDaySchedule(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: ImportDayInput,
): Promise<ImportDayResult> {
  await openCompetition(ctx, actor, competitionId);
  const parsed = importDayInputSchema.safeParse(raw);
  if (!parsed.success) {
    const tooLong = typeof raw.text === "string" && raw.text.length > MAX_SHEET_LENGTH;
    throw new DomainError(t(tooLong ? "T-2923" : "T-2777"), tooLong ? "text" : "plannedMinutes");
  }
  const input = parsed.data;
  const day: Day = input.day;
  if ((await dayRotations(ctx, competitionId, day)).length > 0) {
    throw new DomainError(t("T-2921", { dia: day }));
  }
  const { sheet, problems } = parseScheduleSheet(input.text);
  if (!sheet) return blocked(problems.map(describeProblem));

  const current = await scheduleOf(ctx, competitionId);
  const teams = await sheetTeams(ctx, competitionId);
  const dayBases = await ctx.tx
    .select({
      id: competitionBase.id,
      orderIndex: competitionBase.orderIndex,
      name: competitionBase.name,
    })
    .from(competitionBase)
    .where(and(eq(competitionBase.competitionId, competitionId), eq(competitionBase.day, day)));

  if (teams.length === 0 && sheet.teams.length > MAX_TEAM_NUMBER) {
    return blocked([t("T-2919", { equipos: sheet.teams.length })]);
  }
  const resolved = resolveSheet(sheet, day, teams, dayBases);
  if (resolved.errors.length > 0) return blocked(resolved.errors);

  const { rotations, newTeams, newBases, names } = resolved;
  const allTeams = [
    ...current.teams,
    ...newTeams.map(({ tempId, number }) => ({ id: tempId, number, active: true })),
  ];
  const allBases = [...current.bases, ...newBases.map(({ tempId }) => ({ id: tempId, day }))];
  const { errors, warnings } = newIssues(
    validateSchedule(current.schedule, current.teams, current.bases),
    validateSchedule([...current.schedule, ...rotations], allTeams, allBases),
  );
  const describe = (issue: ScheduleIssue) => describeIssue(issue, names);
  if (errors.length > 0) return blocked(errors.map(describe));
  if (warnings.length > 0 && !input.confirmWarnings) return blocked([], warnings.map(describe));

  const realIds = new Map([
    ...(await insertTeams(ctx, competitionId, newTeams)),
    ...(await insertBases(ctx, competitionId, day, newBases)),
  ]);
  const plannedSeconds = input.plannedMinutes * 60;
  const summary = {
    rotations: rotations.length,
    matchups: await insertRotations(ctx, competitionId, rotations, plannedSeconds, realIds),
    teamsCreated: newTeams.length,
    basesCreated: newBases.length,
  };
  await ctx.audit({
    action: "competition.schedule.import",
    entityType: "competition",
    entityId: competitionId,
    after: { day, plannedMinutes: input.plannedMinutes, ...summary },
  });
  return { saved: true, errors: [], warnings: [], ...summary };
}
