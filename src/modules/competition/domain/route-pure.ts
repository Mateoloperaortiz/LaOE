import { z } from "zod";
import { COMPETITION_STATUSES } from "./competition-status-pure";
import { type PublicTeam, publicTeamSchema } from "./public-team-pure";
import { DAYS, ROTATION_STATUSES, type RotationStatus } from "./schedule-pure";
import { BASE_KINDS, type BaseKind, type Outcome, pointsFor } from "./scoring-pure";

// El recorrido de un equipo (ADR-097), sin I/O: una parada por rotación en la que juega, con la base,
// el rival y cómo le fue. Público como la vitrina: por número de equipo, sin ids ni personas. Con
// poderes, el resultado y los puntos son los oficiales (ADR-098).

export const ROUTE_VERSION = 1;

export const routeStopSchema = z.object({
  day: z.literal(DAYS),
  rotation: z.number().int(),
  status: z.enum(ROTATION_STATUSES),
  base: z.object({
    name: z.string(),
    kind: z.enum(BASE_KINDS),
    location: z.string().nullable(),
  }),
  rival: publicTeamSchema,
  result: z.enum(["WIN", "DRAW", "LOSS"]).nullable(),
  points: z.number().int().nullable(),
});
export type RouteStop = z.infer<typeof routeStopSchema>;

export const teamRouteSchema = z.object({
  version: z.literal(ROUTE_VERSION),
  serverNow: z.iso.datetime(),
  competition: z.object({
    slug: z.string(),
    name: z.string(),
    status: z.enum(COMPETITION_STATUSES).exclude(["DRAFT"]),
    rehearsal: z.boolean(),
  }),
  team: publicTeamSchema,
  stops: z.array(routeStopSchema),
});
export type TeamRoute = z.infer<typeof teamRouteSchema>;

interface RouteSource {
  teamId: string;
  rotations: ReadonlyArray<{
    id: string;
    day: number;
    number: number;
    status: RotationStatus;
  }>;
  matchups: ReadonlyArray<{
    rotationId: string;
    base: { name: string; kind: BaseKind; location: string | null };
    teamA: PublicTeam & { id: string };
    teamB: PublicTeam & { id: string };
    /** El resultado de la cancha. */
    outcome: Outcome | null;
    /** Con poderes: el resultado oficial y los puntos de cada lado. */
    official?: Outcome | null;
    points?: { a: number; b: number } | null;
  }>;
}

/** Cómo le fue al equipo en un enfrentamiento, con el resultado oficial si hubo poderes. */
function resultFor(
  matchup: RouteSource["matchups"][number],
  isA: boolean,
): Pick<RouteStop, "result" | "points"> {
  if (matchup.outcome === null) return { result: null, points: null };
  const outcome = matchup.official ?? matchup.outcome;
  const { a, b } = matchup.points ?? pointsFor(matchup.base.kind, outcome);
  const points = isA ? a : b;
  if (outcome === "DRAW") return { result: "DRAW", points };
  return { result: (outcome === "A_WIN") === isA ? "WIN" : "LOSS", points };
}

/** Las paradas del equipo, por jornada y número de rotación. */
export function toRouteStops(source: RouteSource): RouteStop[] {
  const byRotation = new Map(source.rotations.map((rotation) => [rotation.id, rotation]));
  return source.matchups
    .flatMap((matchup): RouteStop[] => {
      const { base, teamA, teamB } = matchup;
      const isA = teamA.id === source.teamId;
      const rotation = byRotation.get(matchup.rotationId);
      if (!rotation || (!isA && teamB.id !== source.teamId)) return [];
      const rival = isA ? teamB : teamA;
      return [
        {
          day: rotation.day === 2 ? 2 : 1,
          rotation: rotation.number,
          status: rotation.status,
          base: { name: base.name, kind: base.kind, location: base.location },
          rival: { number: rival.number, name: rival.name, color: rival.color },
          ...resultFor(matchup, isA),
        },
      ];
    })
    .sort((x, y) => x.day - y.day || x.rotation - y.rotation);
}
