import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  competitionBase,
  competitionMarket,
  competitionMatchup,
  competitionPowerUse,
  competitionResult,
  competitionRotation,
  competitionTeam,
} from "../schema";
import type { CompetitionActor } from "./access";
import { dayField, idField, openCompetition } from "./command-scope";
import {
  type Day,
  dayOneRounds,
  dayTwoRounds,
  newIssues,
  type ScheduleIssue,
  type ScheduleReport,
  type SeedPairing,
  toSchedule,
  validateSchedule,
} from "./schedule-pure";
import { scheduleRows } from "./schedule-reads";

// --- Calendario ----------------------------------------------------------------------------------

const generateDayInputSchema = z.object({
  day: dayField,
  rotations: z.coerce.number().int().min(1).max(99),
  plannedMinutes: z.coerce.number().int().min(1).max(240),
});
export type GenerateDayInput = z.input<typeof generateDayInputSchema>;

/** Las rotaciones de una jornada, en orden. */
export async function dayRotations(ctx: CommandContext, competitionId: string, dayNumber: Day) {
  return ctx.tx
    .select()
    .from(competitionRotation)
    .where(
      and(
        eq(competitionRotation.competitionId, competitionId),
        eq(competitionRotation.day, dayNumber),
      ),
    )
    .orderBy(asc(competitionRotation.number));
}

/** Los cruces por siembra de una jornada. Cada una se construye sola: la 2 existe para menos tamaños que
 *  la 1 (con 9 bases no hay construcción) y eso no debe impedir generar la 1. */
async function buildRounds(
  ctx: CommandContext,
  competitionId: string,
  { day, rotations }: { day: Day; rotations: number },
  baseCount: number,
): Promise<SeedPairing[][]> {
  try {
    if (day === 1) return dayOneRounds(baseCount, rotations);
    const dayOneRotations = (await dayRotations(ctx, competitionId, 1)).length;
    return dayTwoRounds(baseCount, Math.min(Math.max(dayOneRotations, 1), baseCount), rotations);
  } catch {
    throw new DomainError(t("T-2893", { bases: baseCount, dia: day }));
  }
}

/** Genera las rotaciones de una jornada (ADR-089). La siembra k es el k-ésimo equipo activo por número;
 *  hacen falta el doble de equipos que de bases. */
export async function generateDaySchedule(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: GenerateDayInput,
): Promise<{ rotations: number; matchups: number }> {
  await openCompetition(ctx, actor, competitionId);
  const parsed = generateDayInputSchema.safeParse(raw);
  if (!parsed.success) throw new DomainError(t("T-2777"), "plannedMinutes");
  const input = parsed.data;
  if ((await dayRotations(ctx, competitionId, input.day)).length > 0) {
    throw new DomainError(t("T-2771", { dia: input.day }));
  }
  const teams = await ctx.tx
    .select({ id: competitionTeam.id })
    .from(competitionTeam)
    .where(
      and(eq(competitionTeam.competitionId, competitionId), eq(competitionTeam.status, "ACTIVE")),
    )
    .orderBy(asc(competitionTeam.number));
  const bases = await ctx.tx
    .select({ id: competitionBase.id })
    .from(competitionBase)
    .where(
      and(eq(competitionBase.competitionId, competitionId), eq(competitionBase.day, input.day)),
    )
    .orderBy(asc(competitionBase.orderIndex));
  const baseCount = bases.length;
  if (
    baseCount < 3 ||
    baseCount % 2 === 0 ||
    teams.length !== 2 * baseCount ||
    input.rotations > baseCount
  ) {
    throw new DomainError(
      t("T-2770", {
        dia: input.day,
        equipos: 2 * Math.max(baseCount, 1),
        bases: baseCount,
        hayEquipos: teams.length,
        hayBases: baseCount,
      }),
    );
  }
  const seeds = await buildRounds(ctx, competitionId, input, baseCount);
  let matchups = 0;
  for (const [index, round] of seeds.entries()) {
    const rotation = await writtenRow(
      ctx.tx
        .insert(competitionRotation)
        .values({
          competitionId,
          day: input.day,
          number: index + 1,
          plannedSeconds: input.plannedMinutes * 60,
        })
        .returning({ id: competitionRotation.id }),
    );
    const rows = round.map((pairing) => {
      const base = bases[pairing.base];
      const teamA = teams[pairing.a - 1];
      const teamB = teams[pairing.b - 1];
      if (!base || !teamA || !teamB) throw new Error("seed out of range");
      return { rotationId: rotation.id, baseId: base.id, teamAId: teamA.id, teamBId: teamB.id };
    });
    await ctx.tx.insert(competitionMatchup).values(rows);
    matchups += rows.length;
  }
  await ctx.audit({
    action: "competition.schedule.generate",
    entityType: "competition",
    entityId: competitionId,
    after: { day: input.day, rotations: seeds.length, plannedMinutes: input.plannedMinutes },
  });
  return { rotations: seeds.length, matchups };
}

/** Borra el calendario de una jornada que todavía no tiene resultados ni rotación en curso. */
export async function deleteDaySchedule(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  rawDay: number,
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const dayNumber = dayField.parse(rawDay);
  const rotations = await dayRotations(ctx, competitionId, dayNumber);
  if (rotations.length === 0) return;
  const ids = rotations.map((rotation) => rotation.id);
  const [withResult] = await ctx.tx
    .select({ id: competitionResult.id })
    .from(competitionResult)
    .innerJoin(competitionMatchup, eq(competitionMatchup.id, competitionResult.matchupId))
    .where(inArray(competitionMatchup.rotationId, ids))
    .limit(1);
  if (withResult || rotations.some((rotation) => rotation.status !== "PENDING")) {
    throw new DomainError(t("T-2772", { dia: dayNumber }));
  }
  await ctx.tx.delete(competitionRotation).where(inArray(competitionRotation.id, ids));
  await ctx.audit({
    action: "competition.schedule.delete",
    entityType: "competition",
    entityId: competitionId,
    before: { day: dayNumber, rotations: rotations.length },
  });
}

/** El calendario completo como lo lee el validador. */
export async function scheduleOf(ctx: CommandContext, competitionId: string) {
  const { rotations, matchups } = await scheduleRows(competitionId, ctx.tx);
  const teams = await ctx.tx
    .select({
      id: competitionTeam.id,
      number: competitionTeam.number,
      status: competitionTeam.status,
    })
    .from(competitionTeam)
    .where(eq(competitionTeam.competitionId, competitionId));
  const bases = await ctx.tx
    .select({ id: competitionBase.id, day: competitionBase.day })
    .from(competitionBase)
    .where(eq(competitionBase.competitionId, competitionId));
  return { rotations, ...toSchedule(rotations, matchups, teams, bases) };
}

const rotationMatchupsSchema = z.object({
  matchups: z
    .array(
      z.object({
        baseId: idField,
        teamAId: idField,
        teamBId: idField,
      }),
    )
    .min(1)
    .max(99),
  confirmWarnings: z.coerce.boolean().default(false),
});
export type RotationMatchupsInput = z.input<typeof rotationMatchupsSchema>;

export interface RotationMatchupsResult {
  saved: boolean;
  report: ScheduleReport;
  /** Advertencias que el cambio agrega y que hay que confirmar. */
  newWarnings: ScheduleIssue[];
}

/** Los cruces de una rotación no se cambian con resultados, con poderes o con una base empezada: los
 *  poderes van por rotación y equipo, así que cambiaría la base de uno ya registrado. */
async function assertUnplayed(ctx: CommandContext, rotationId: string, matchupIds: string[]) {
  const [withResult] = await ctx.tx
    .select({ id: competitionResult.id })
    .from(competitionResult)
    .where(
      and(inArray(competitionResult.matchupId, matchupIds), isNull(competitionResult.supersededAt)),
    )
    .limit(1);
  if (withResult) throw new DomainError(t("T-2791"));
  const [withPower] = await ctx.tx
    .select({ id: competitionPowerUse.id })
    .from(competitionPowerUse)
    .where(
      and(eq(competitionPowerUse.rotationId, rotationId), eq(competitionPowerUse.status, "ACTIVE")),
    )
    .limit(1);
  const [started] = await ctx.tx
    .select({ id: competitionMatchup.id })
    .from(competitionMatchup)
    .where(
      and(eq(competitionMatchup.rotationId, rotationId), isNotNull(competitionMatchup.startedAt)),
    )
    .limit(1);
  if (withPower || started) throw new DomainError(t("T-3058"));
}

/** Reemplaza los enfrentamientos de una rotación. Los errores del validador bloquean; las advertencias
 *  nuevas piden confirmar. */
export async function saveRotationMatchups(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  rotationId: string,
  raw: RotationMatchupsInput,
): Promise<RotationMatchupsResult> {
  await openCompetition(ctx, actor, competitionId);
  const input = rotationMatchupsSchema.parse(raw);
  const current = await scheduleOf(ctx, competitionId);
  const rotation = current.rotations.find((item) => item.id === rotationId);
  if (!rotation) throw new DomainError(t("T-2764"));
  if (rotation.status === "CLOSED") throw new DomainError(t("T-2774"));
  const existing = current.schedule.find((item) => item.id === rotationId)?.matchups ?? [];
  const existingIds = existing.flatMap((matchup) => (matchup.id ? [matchup.id] : []));
  if (existingIds.length > 0) await assertUnplayed(ctx, rotationId, existingIds);
  const before = validateSchedule(current.schedule, current.teams, current.bases);
  const proposed = current.schedule.map((item) =>
    item.id === rotationId ? { ...item, matchups: input.matchups } : item,
  );
  const report = validateSchedule(proposed, current.teams, current.bases);
  const { warnings: newWarnings } = newIssues(before, report);
  if (report.errors.length > 0 || (newWarnings.length > 0 && !input.confirmWarnings)) {
    return { saved: false, report, newWarnings };
  }
  if (existingIds.length > 0) {
    await ctx.tx
      .update(competitionMarket)
      .set({ matchupId: null })
      .where(inArray(competitionMarket.matchupId, existingIds));
  }
  await ctx.tx.delete(competitionMatchup).where(eq(competitionMatchup.rotationId, rotationId));
  await ctx.tx
    .insert(competitionMatchup)
    .values(
      input.matchups.map((matchup) => ({ ...matchup, rotationId, source: "MANUAL" as const })),
    );
  await ctx.audit({
    action: "competition.rotation.matchups",
    entityType: "competition_rotation",
    entityId: rotationId,
    before: existing.map(({ baseId, teamAId, teamBId }) => ({ baseId, teamAId, teamBId })),
    after: input.matchups,
  });
  return { saved: true, report, newWarnings };
}
