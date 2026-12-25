import { and, type Column, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { isMacroeventDirector } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { competition, competitionTeam, competitionTeamCaptain } from "../schema";
import { assertOperator, type CompetitionActor, THE_GAMES_ROLE_CODE } from "./access";
import { isClosedCompetition } from "./competition-status-pure";
import { DAYS } from "./schedule-pure";

// Lo que comparten los comandos de The Games: los campos de sus entradas, abrir la competencia con su
// candado y su permiso (ADR-072), y los equipos y capitanes que tocan varios.

export const dayField = z.coerce.number().int().pipe(z.literal(DAYS));
export const idField = z.string().trim().min(1);

/** La fila `id`, solo si es de la competencia: una ajena se responde como inexistente. */
export function inCompetition(
  table: { id: Column; competitionId: Column },
  competitionId: string,
  id: string,
) {
  return and(eq(table.id, id), eq(table.competitionId, competitionId));
}

export async function ownedTeam(ctx: CommandContext, competitionId: string, teamId: string) {
  return requireRow(
    ctx.tx
      .select()
      .from(competitionTeam)
      .where(inCompetition(competitionTeam, competitionId, teamId))
      .limit(1),
    t("T-2764"),
  );
}

/** Bloquea la competencia sin mirar su estado. */
export async function lockedCompetition(ctx: CommandContext, competitionId: string) {
  return requireRow(
    ctx.tx.select().from(competition).where(eq(competition.id, competitionId)).for("update"),
    t("T-2764"),
  );
}

/** Borra los capitanes de todos los equipos de la competencia (ADR-095) y dice cuántos había. */
export async function purgeCaptains(ctx: CommandContext, competitionId: string): Promise<number> {
  const teams = ctx.tx
    .select({ id: competitionTeam.id })
    .from(competitionTeam)
    .where(eq(competitionTeam.competitionId, competitionId));
  const removed = await ctx.tx
    .delete(competitionTeamCaptain)
    .where(inArray(competitionTeamCaptain.teamId, teams))
    .returning({ id: competitionTeamCaptain.id });
  return removed.length;
}

/** Bloquea la competencia y comprueba que todavía admite cambios. Todos los comandos la bloquean
 *  primero, así el orden de los candados es siempre el mismo. */
export async function writableCompetition(ctx: CommandContext, competitionId: string) {
  const row = await lockedCompetition(ctx, competitionId);
  if (isClosedCompetition(row.status)) throw new DomainError(t("T-2793"));
  return row;
}

/** La competencia existe, admite cambios y el actor la opera. */
export async function openCompetition(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
) {
  const row = await writableCompetition(ctx, competitionId);
  await assertOperator(actor, competitionId, ctx.tx);
  return row;
}

/** Lanza si no es ADMIN ni dirige el macroevento de la edición. */
export async function assertDirector(
  ctx: CommandContext,
  actor: CompetitionActor,
  editionId: string,
): Promise<void> {
  if (actor.isAdmin) return;
  if (!(await isMacroeventDirector(actor.personId, editionId, THE_GAMES_ROLE_CODE, ctx.tx))) {
    throw new DomainError(t("T-2765"));
  }
}

/** Los equipos con lo que hace falta para reconocerlos en una hoja pegada. */
export async function sheetTeams(ctx: CommandContext, competitionId: string) {
  return ctx.tx
    .select({ id: competitionTeam.id, number: competitionTeam.number, name: competitionTeam.name })
    .from(competitionTeam)
    .where(eq(competitionTeam.competitionId, competitionId));
}
