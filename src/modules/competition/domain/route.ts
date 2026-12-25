import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { competitionTeam } from "../schema";
import { publicMemo } from "./public-memo";
import { getCompetitionBySlug } from "./reads";
import { ROUTE_VERSION, type TeamRoute, teamRouteSchema } from "./route-pure";
import { listRouteStops } from "./schedule-reads";

// El recorrido público de un equipo (ADR-097), con el memo de la vitrina.

const memo = publicMemo<Omit<TeamRoute, "serverNow"> | null>();

async function build(slug: string, number: number): Promise<Omit<TeamRoute, "serverNow"> | null> {
  const row = await getCompetitionBySlug(slug);
  if (!row || row.status === "DRAFT") return null;
  const [team] = await getDb()
    .select()
    .from(competitionTeam)
    .where(and(eq(competitionTeam.competitionId, row.id), eq(competitionTeam.number, number)))
    .limit(1);
  if (!team) return null;
  return {
    version: ROUTE_VERSION,
    competition: {
      slug: row.slug,
      name: row.name,
      status: row.status,
      rehearsal: row.isRehearsal,
    },
    team: { number: team.number, name: team.name, color: team.color },
    stops: await listRouteStops(row.id, team.id),
  };
}

/** El recorrido de un equipo de una competencia pública; `null` si no existe o es DRAFT. */
export async function getTeamRoute(
  slug: string,
  number: number,
  now = new Date(),
): Promise<TeamRoute | null> {
  const body = await memo.read(`${slug}:${number}`, now, () => build(slug, number));
  return body ? teamRouteSchema.parse({ ...body, serverNow: now.toISOString() }) : null;
}

/** Solo para pruebas. */
export const clearRouteMemo = memo.clear;
