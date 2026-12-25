import { z } from "zod";
import { COMPETITION_STATUSES } from "./competition-status-pure";
import { DAYS, type Day, ROTATION_STATUSES, type RotationStatus } from "./schedule-pure";
import { BASE_KINDS, type BaseKind, type Outcome, pointsFor } from "./scoring-pure";
import { type PublicTeam, publicTeamSchema } from "./team-pure";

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
    day: Day;
    number: number;
    status: RotationStatus;
  }>;
  matchups: ReadonlyArray<{
    rotationId: string;
    base: { name: string; kind: BaseKind; location: string | null };
    teamA: PublicTeam & { id: string };
    teamB: PublicTeam & { id: string };
    official: Outcome | null;
    /** Los puntos de cada lado con poderes; sin ellos, `null` y salen del tipo de base. */
    points: { a: number; b: number } | null;
  }>;
}

/** Cómo le fue al equipo en un enfrentamiento, según el resultado oficial. */
function resultFor(
  { base, official, points }: RouteSource["matchups"][number],
  isA: boolean,
): Pick<RouteStop, "result" | "points"> {
  if (official === null) return { result: null, points: null };
  const { a, b } = points ?? pointsFor(base.kind, official);
  const own = isA ? a : b;
  if (official === "DRAW") return { result: "DRAW", points: own };
  return { result: (official === "A_WIN") === isA ? "WIN" : "LOSS", points: own };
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
          day: rotation.day,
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
