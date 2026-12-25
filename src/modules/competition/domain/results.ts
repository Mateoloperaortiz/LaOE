import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  competitionBase,
  competitionMatchup,
  competitionPointEntry,
  competitionResult,
  competitionRotation,
} from "../schema";
import { assertCanRecordAt, type CompetitionActor } from "./access";
import { idField, openCompetition, writableCompetition } from "./command-scope";
import { powerName } from "./labels";
import { type PowerUseInput, resolvePowers } from "./powers-pure";
import { activePowerUses } from "./powers-reads";
import { type Outcome, pointsFor } from "./scoring-pure";

// --- Resultados ----------------------------------------------------------------------------------

const resultInputSchema = z.object({
  matchupId: idField,
  outcome: z.enum(["A_WIN", "B_WIN", "DRAW"]),
  notes: z.string().trim().max(500).default(""),
});
export type ResultInput = z.input<typeof resultInputSchema>;

/** El enfrentamiento con su rotación y el tipo de base, bloqueado para escribir. Uno de otra
 *  competencia se responde como inexistente (ADR-072). */
export async function lockedMatchup(ctx: CommandContext, competitionId: string, matchupId: string) {
  return requireRow(
    ctx.tx
      .select({
        matchup: competitionMatchup,
        rotation: competitionRotation,
        baseKind: competitionBase.kind,
      })
      .from(competitionMatchup)
      .innerJoin(competitionRotation, eq(competitionRotation.id, competitionMatchup.rotationId))
      .innerJoin(competitionBase, eq(competitionBase.id, competitionMatchup.baseId))
      .where(
        and(
          eq(competitionMatchup.id, matchupId),
          eq(competitionRotation.competitionId, competitionId),
        ),
      )
      .for("update", { of: competitionMatchup }),
    t("T-2764"),
  );
}

type LockedMatchup = Awaited<ReturnType<typeof lockedMatchup>>;

export async function currentResult(ctx: CommandContext, matchupId: string) {
  const [row] = await ctx.tx
    .select()
    .from(competitionResult)
    .where(and(eq(competitionResult.matchupId, matchupId), isNull(competitionResult.supersededAt)))
    .limit(1);
  return row;
}

/** Reemplaza el resultado vigente, si lo hay, y revierte sus filas del libro. */
async function supersede(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  matchupId: string,
  reason: string,
  now: Date,
) {
  const [current] = await ctx.tx
    .select()
    .from(competitionResult)
    .where(and(eq(competitionResult.matchupId, matchupId), isNull(competitionResult.supersededAt)))
    .for("update");
  if (!current) return null;
  await ctx.tx
    .update(competitionResult)
    .set({ supersededAt: now, supersedeReason: reason })
    .where(eq(competitionResult.id, current.id));
  const entries = await ctx.tx
    .select()
    .from(competitionPointEntry)
    .where(
      and(eq(competitionPointEntry.resultId, current.id), eq(competitionPointEntry.kind, "MATCH")),
    );
  for (const entry of entries) {
    await ctx.tx.insert(competitionPointEntry).values({
      competitionId,
      teamId: entry.teamId,
      day: entry.day,
      kind: "REVERSAL",
      points: -entry.points,
      reason,
      reversalOfId: entry.id,
      createdById: actor.personId,
    });
  }
  return current;
}

/** Los poderes activos de un enfrentamiento, con su lado. */
async function matchupPowerUses(
  ctx: CommandContext,
  matchup: { rotationId: string; teamAId: string; teamBId: string },
): Promise<PowerUseInput[]> {
  const teamIds = [matchup.teamAId, matchup.teamBId];
  const rows = await activePowerUses(ctx.tx, matchup.rotationId, teamIds);
  return rows.map((row) => ({
    id: row.id,
    side: row.teamId === matchup.teamAId ? ("A" as const) : ("B" as const),
    power: row.power,
  }));
}

/** Inserta el resultado y sus filas del libro con los puntos oficiales. Con poderes, el resolvedor de
 *  ADR-098 fija el resultado oficial y su desglose; sin poderes, son los de la cancha. */
async function writeResult(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  { matchup, rotation, baseKind }: LockedMatchup,
  outcome: Outcome,
  notes: string,
) {
  const uses = await matchupPowerUses(ctx, matchup);
  const resolution = uses.length > 0 ? resolvePowers({ baseKind, outcome, uses }) : null;
  const points = resolution?.points ?? pointsFor(baseKind, outcome);
  const result = await writtenRow(
    ctx.tx
      .insert(competitionResult)
      .values({
        matchupId: matchup.id,
        outcome,
        notes,
        recordedById: actor.personId,
        officialOutcome: resolution?.official ?? null,
        powerDetail: resolution?.detail ?? null,
      })
      .returning({ id: competitionResult.id }),
  );
  const reason = resolution
    ? t("T-3061", { poderes: uses.map((use) => powerName(use.power)).join(", ") })
    : "";
  const entries = [
    { teamId: matchup.teamAId, points: points.a },
    { teamId: matchup.teamBId, points: points.b },
  ].filter((entry) => entry.points !== 0);
  if (entries.length > 0) {
    await ctx.tx.insert(competitionPointEntry).values(
      entries.map((entry) => ({
        competitionId,
        teamId: entry.teamId,
        day: rotation.day,
        kind: "MATCH" as const,
        points: entry.points,
        reason,
        resultId: result.id,
        createdById: actor.personId,
      })),
    );
  }
  return { resultId: result.id, points, resolution };
}

/** Registra el desenlace de la cancha y cierra la declaración de poderes. El juez registra una sola vez,
 *  en su base y en la rotación en curso; corregir es de la operación (ADR-106). */
export async function recordResult(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: ResultInput,
  now = new Date(),
): Promise<{ changed: boolean; resultId: string }> {
  const input = resultInputSchema.parse(raw);
  await writableCompetition(ctx, competitionId);
  const locked = await lockedMatchup(ctx, competitionId, input.matchupId);
  const { matchup, rotation } = locked;
  const { operator } = await assertCanRecordAt(actor, competitionId, matchup.baseId, ctx.tx);
  if (!operator && rotation.status !== "ACTIVE") throw new DomainError(t("T-2775"));
  if (!matchup.startedAt) {
    await ctx.tx
      .update(competitionMatchup)
      .set({ startedAt: now, startedById: actor.personId })
      .where(eq(competitionMatchup.id, matchup.id));
  }
  const current = await currentResult(ctx, matchup.id);
  if (current?.outcome === input.outcome) {
    // Para el juez, repetirlo no hace nada (un doble toque), ni siquiera sobre las notas.
    if (operator && current.notes !== input.notes) {
      await ctx.tx
        .update(competitionResult)
        .set({ notes: input.notes })
        .where(eq(competitionResult.id, current.id));
    }
    return { changed: false, resultId: current.id };
  }
  if (current && !operator) throw new DomainError(t("T-3200"));
  const previous = await supersede(ctx, actor, competitionId, matchup.id, t("T-2794"), now);
  const written = await writeResult(ctx, actor, competitionId, locked, input.outcome, input.notes);
  await ctx.audit({
    action: previous ? "competition.result.correct" : "competition.result.record",
    entityType: "competition_matchup",
    entityId: matchup.id,
    before: previous
      ? { outcome: previous.outcome, official: previous.officialOutcome ?? previous.outcome }
      : undefined,
    after: {
      outcome: input.outcome,
      points: written.points,
      ...(written.resolution
        ? { official: written.resolution.official, powers: written.resolution.detail.uses }
        : {}),
    },
  });
  return { changed: true, resultId: written.resultId };
}

/** El líder cierra los poderes de su base: desde aquí no se registran más, y la cuenta de «El adversario
 *  empieza 1 min tarde» sale de esta hora. Confirmar dos veces conserva la primera. */
export async function startMatchup(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  matchupId: string,
  now = new Date(),
): Promise<{ changed: boolean }> {
  await writableCompetition(ctx, competitionId);
  const { matchup, rotation } = await lockedMatchup(ctx, competitionId, matchupId);
  await assertCanRecordAt(actor, competitionId, matchup.baseId, ctx.tx);
  if (matchup.startedAt) return { changed: false };
  if (rotation.status !== "ACTIVE") throw new DomainError(t("T-3060"));
  await ctx.tx
    .update(competitionMatchup)
    .set({ startedAt: now, startedById: actor.personId })
    .where(eq(competitionMatchup.id, matchup.id));
  await ctx.audit({
    action: "competition.matchup.start",
    entityType: "competition_matchup",
    entityId: matchup.id,
    after: { startedAt: now },
  });
  return { changed: true };
}

/** Vuelve a calcular el resultado vigente con los poderes de ahora. Sin resultado no hace nada. Quien lo
 *  llama ya comprobó el permiso. */
export async function rescoreMatchup(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  matchupId: string,
  reason: string,
  now = new Date(),
): Promise<boolean> {
  const locked = await lockedMatchup(ctx, competitionId, matchupId);
  const previous = await supersede(ctx, actor, competitionId, matchupId, reason, now);
  if (!previous) return false;
  const written = await writeResult(
    ctx,
    actor,
    competitionId,
    locked,
    previous.outcome,
    previous.notes,
  );
  await ctx.audit({
    action: "competition.result.rescore",
    entityType: "competition_matchup",
    entityId: matchupId,
    before: { official: previous.officialOutcome ?? previous.outcome },
    after: {
      official: written.resolution?.official ?? previous.outcome,
      points: written.points,
      reason,
    },
  });
  return true;
}

/** Anula el resultado vigente: el enfrentamiento vuelve a quedar pendiente. Solo un operador. */
export async function voidResult(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  matchupId: string,
  now = new Date(),
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  await lockedMatchup(ctx, competitionId, matchupId);
  const previous = await supersede(ctx, actor, competitionId, matchupId, t("T-2795"), now);
  if (!previous) return;
  await ctx.audit({
    action: "competition.result.void",
    entityType: "competition_matchup",
    entityId: matchupId,
    before: { outcome: previous.outcome },
  });
}
