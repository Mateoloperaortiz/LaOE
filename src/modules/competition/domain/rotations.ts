import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { competitionRotation } from "../schema";
import type { CompetitionActor } from "./access";
import { inCompetition, openCompetition } from "./command-scope";
import { nextPendingRotation } from "./schedule-pure";

// --- Rotaciones ----------------------------------------------------------------------------------

async function ownedRotation(ctx: CommandContext, competitionId: string, rotationId: string) {
  return requireRow(
    ctx.tx
      .select()
      .from(competitionRotation)
      .where(inCompetition(competitionRotation, competitionId, rotationId))
      .for("update"),
    t("T-2764"),
  );
}

async function activeRotation(ctx: CommandContext, competitionId: string) {
  const [row] = await ctx.tx
    .select()
    .from(competitionRotation)
    .where(
      and(
        eq(competitionRotation.competitionId, competitionId),
        eq(competitionRotation.status, "ACTIVE"),
      ),
    )
    .for("update");
  return row ?? null;
}

/** Inicia una rotación pendiente (o reabre una cerrada) con su reloj en UTC (ADR-020). */
export async function startRotation(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  rotationId: string,
  now = new Date(),
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const rotation = await ownedRotation(ctx, competitionId, rotationId);
  if (rotation.status === "ACTIVE") return;
  const active = await activeRotation(ctx, competitionId);
  if (active) throw new DomainError(t("T-2773"));
  const reopening = rotation.status === "CLOSED";
  const startsAt = reopening && rotation.startsAt ? rotation.startsAt : now;
  const endsAt =
    reopening && rotation.endsAt && rotation.endsAt > now
      ? rotation.endsAt
      : new Date(now.getTime() + rotation.plannedSeconds * 1000);
  await ctx.tx
    .update(competitionRotation)
    .set({
      status: "ACTIVE",
      startsAt,
      endsAt,
      startedById: rotation.startedById ?? actor.personId,
      closedAt: null,
    })
    .where(eq(competitionRotation.id, rotationId));
  await ctx.audit({
    action: reopening ? "competition.rotation.reopen" : "competition.rotation.start",
    entityType: "competition_rotation",
    entityId: rotationId,
    after: { startsAt, endsAt },
  });
}

/** Corre el final del reloj de la rotación en curso; nunca antes de ahora. */
export async function adjustRotationTimer(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  rotationId: string,
  deltaSeconds: number,
  now = new Date(),
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const rotation = await ownedRotation(ctx, competitionId, rotationId);
  if (rotation.status !== "ACTIVE" || !rotation.endsAt || !rotation.startsAt) {
    throw new DomainError(t("T-2774"));
  }
  const delta = z.coerce.number().int().min(-14_400).max(14_400).parse(deltaSeconds);
  const floor = Math.max(now.getTime(), rotation.startsAt.getTime() + 1000);
  const endsAt = new Date(Math.max(rotation.endsAt.getTime() + delta * 1000, floor));
  await ctx.tx
    .update(competitionRotation)
    .set({ endsAt })
    .where(eq(competitionRotation.id, rotationId));
  await ctx.audit({
    action: "competition.rotation.timer",
    entityType: "competition_rotation",
    entityId: rotationId,
    before: { endsAt: rotation.endsAt },
    after: { endsAt },
  });
}

/** Cierra la rotación en curso. Los enfrentamientos sin resultado quedan pendientes, a la vista. */
export async function closeRotation(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  rotationId: string,
  now = new Date(),
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const rotation = await ownedRotation(ctx, competitionId, rotationId);
  if (rotation.status !== "ACTIVE") throw new DomainError(t("T-2774"));
  await ctx.tx
    .update(competitionRotation)
    .set({ status: "CLOSED", closedAt: now })
    .where(eq(competitionRotation.id, rotationId));
  await ctx.audit({
    action: "competition.rotation.close",
    entityType: "competition_rotation",
    entityId: rotationId,
    after: { closedAt: now },
  });
}

/** Cierra la rotación en curso, si hay, e inicia la que sigue (ADR-118). Sin ninguna, solo cierra. */
export async function advanceRotation(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  now = new Date(),
): Promise<{ rotationId: string | null }> {
  await openCompetition(ctx, actor, competitionId);
  const active = await activeRotation(ctx, competitionId);
  if (active) await closeRotation(ctx, actor, competitionId, active.id, now);
  const next = nextPendingRotation(
    await ctx.tx
      .select({
        id: competitionRotation.id,
        day: competitionRotation.day,
        number: competitionRotation.number,
        status: competitionRotation.status,
      })
      .from(competitionRotation)
      .where(eq(competitionRotation.competitionId, competitionId)),
  );
  if (!next) return { rotationId: null };
  await startRotation(ctx, actor, competitionId, next.id, now);
  return { rotationId: next.id };
}
