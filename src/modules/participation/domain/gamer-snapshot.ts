import { z } from "zod";
import { GAMER_RANKING_METRICS, type GamerRankingMetric } from "../gamer-types";

export const standingGamer = z.object({
  rank: z.number().int(),
  personId: z.string(),
  name: z.string(),
  points: z.number().int().nonnegative().nullable().default(null),
  participations: z.number().int(),
  activeDays: z.number().int(),
});

export const gamerSnapshotStats = z.object({
  gamerRankingMetric: z.enum(GAMER_RANKING_METRICS).nullable().optional(),
  gamerPositions: z
    .array(
      z.object({
        personId: z.string(),
        rank: z.number().int(),
        points: z.number().int().nonnegative().nullable().default(null),
        participations: z.number().int().optional(),
        activeDays: z.number().int().optional(),
      }),
    )
    .optional(),
  gamerPlayers: z.number().int().optional(),
});

/** Una columna topGamer vacía por migración no demuestra que el cierre guardara esa competencia. */
export function storedGamerMetric(
  stats: z.infer<typeof gamerSnapshotStats>,
): GamerRankingMetric | null {
  if (stats.gamerRankingMetric !== undefined) return stats.gamerRankingMetric;
  return stats.gamerPositions === undefined ? null : "PARTICIPATIONS";
}
