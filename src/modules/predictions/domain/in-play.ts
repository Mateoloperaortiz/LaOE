import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { getOccasionsByIds } from "@/modules/participation";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { predictionTicket } from "../schema";

// Con los puntos cerrados el libro del semestre no acepta movimientos: lo que siga en juego ya no se
// podría pagar ni devolver (ADR-197, precisión del 2026-12-25).

interface MatchInPlay {
  id: string;
  title: string;
  startsAt: Date;
  /** Cuántos pronósticos de la gente siguen sin resolver y cuántos GH Points apostaron en ellos. */
  tickets: number;
  stake: number;
}

function inPlayByMatch(termId: string, exec: Executor) {
  return exec
    .select({
      occasionId: predictionTicket.occasionId,
      tickets: sql<number>`count(*)::int`,
      stake: sql<number>`sum(${predictionTicket.stake})::int`,
    })
    .from(predictionTicket)
    .where(and(eq(predictionTicket.termId, termId), eq(predictionTicket.status, "OPEN")))
    .groupBy(predictionTicket.occasionId);
}

/** Cuántos pronósticos y cuántos GH Points suman, con los nombres que piden los textos. */
export function inPlayTotals(rows: readonly Pick<MatchInPlay, "tickets" | "stake">[]) {
  return {
    n: rows.reduce((sum, row) => sum + row.tickets, 0),
    m: rows.reduce((sum, row) => sum + row.stake, 0),
  };
}

/** Para `closeTermPointsAs`, que la llama con el semestre ya tomado: ninguna apuesta entra después. */
export async function assertNothingInPlay(termId: string, exec: Executor): Promise<void> {
  const rows = await inPlayByMatch(termId, exec);
  if (rows.length > 0) throw new DomainError(t("T-6059", inPlayTotals(rows)));
}

/** Los partidos que detienen el cierre de puntos del semestre, del más viejo al más nuevo. */
export async function listMatchesInPlay(termId: string): Promise<MatchInPlay[]> {
  const rows = await inPlayByMatch(termId, getDb());
  const matches = await getOccasionsByIds(rows.map((row) => row.occasionId));
  return rows
    .flatMap(({ occasionId, tickets, stake }) => {
      const match = matches.get(occasionId);
      return match
        ? [{ id: match.id, title: match.title, startsAt: match.startsAt, tickets, stake }]
        : [];
    })
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
