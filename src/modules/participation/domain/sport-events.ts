import { sql } from "drizzle-orm";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { sportsMatchUpdated } from "@/domain-events/participation";
import { sportMatchBoard } from "../schema";

/** También versiona un cambio de ficha o una cancelación en la misma transacción de la ocasión. */
export async function touchSportMatch(ctx: CommandContext, matchId: string) {
  const [row] = await ctx.tx
    .insert(sportMatchBoard)
    .values({ matchId, version: 1 })
    .onConflictDoUpdate({
      target: sportMatchBoard.matchId,
      set: { version: sql`${sportMatchBoard.version} + 1` },
    })
    .returning({ version: sportMatchBoard.version });
  if (row) await ctx.emit(eventOf(sportsMatchUpdated, { matchId, version: row.version }));
}
