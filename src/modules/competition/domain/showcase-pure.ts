import { z } from "zod";
import { MARKET_STATUSES, type MarketStatus } from "./betting-pure";
import { COMPETITION_STATUSES, type CompetitionStatus } from "./competition-status-pure";
import { type PublicTeam, publicTeamLookup, publicTeamSchema } from "./public-team-pure";
import { DAYS, ROTATION_STATUSES, type RotationStatus } from "./schedule-pure";
import { BASE_KINDS, type BaseKind, OUTCOMES, type Outcome } from "./scoring-pure";

// La vitrina pública de The Games (ADR-090): lo que lee dias.oeeafit.com. JSON versionado, sin datos
// personales ni ids de persona, validado antes de salir. La única excepción son los nombres de los
// capitanes, cuando el ADMIN los publica (ADR-095); su celular nunca. Un cambio incompatible sube
// `version`.

export const SHOWCASE_VERSION = 1;
export const ANNOUNCEMENT_LEVELS = ["INFO", "WARNING", "URGENT"] as const;

const standingRowSchema = publicTeamSchema.extend({
  rank: z.number().int(),
  points: z.number().int(),
  played: z.number().int(),
  wins: z.number().int(),
  draws: z.number().int(),
  losses: z.number().int(),
});

const rotationSchema = z.object({
  day: z.literal(DAYS),
  number: z.number().int(),
  status: z.enum(ROTATION_STATUSES),
  plannedSeconds: z.number().int(),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  matchups: z.array(
    z.object({
      base: z.object({
        name: z.string(),
        kind: z.enum(BASE_KINDS),
        location: z.string().nullable(),
      }),
      teamA: publicTeamSchema,
      teamB: publicTeamSchema,
      outcome: z.enum(OUTCOMES).nullable(),
    }),
  ),
});

export const showcaseSchema = z.object({
  version: z.literal(SHOWCASE_VERSION),
  serverNow: z.iso.datetime(),
  competition: z.object({
    slug: z.string(),
    name: z.string(),
    status: z.enum(COMPETITION_STATUSES).exclude(["DRAFT"]),
    rehearsal: z.boolean(),
    days: z.object({ 1: z.iso.date().nullable(), 2: z.iso.date().nullable() }),
  }),
  standings: z.object({
    overall: z.array(standingRowSchema),
    day1: z.array(standingRowSchema),
    day2: z.array(standingRowSchema),
  }),
  currentRotation: rotationSchema.nullable(),
  nextRotation: rotationSchema.nullable(),
  announcements: z.array(
    z.object({
      id: z.string(),
      message: z.string(),
      level: z.enum(ANNOUNCEMENT_LEVELS),
      createdAt: z.iso.datetime(),
    }),
  ),
  betting: z.object({
    enabled: z.boolean(),
    markets: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        state: z.enum(MARKET_STATUSES).exclude(["DRAFT"]),
        closesAt: z.iso.datetime().nullable(),
        winner: z.number().int().nullable(),
        options: z.array(publicTeamSchema.extend({ pool: z.number().int() })),
      }),
    ),
    balances: z.array(publicTeamSchema.extend({ balance: z.number().int() })),
  }),
  /** Vacío mientras el ADMIN no publique los capitanes. */
  captains: z.array(z.object({ number: z.number().int(), names: z.array(z.string()) })),
  /** ADR-107: la Dirección ocultó la tabla mientras se juega; las tres tablas van vacías. */
  standingsHidden: z.boolean(),
  /** ADR-107: los equipos, por número, para nombrarlos aunque la tabla esté oculta. */
  teams: z.array(publicTeamSchema),
});

export type Showcase = z.infer<typeof showcaseSchema>;
export type ShowcaseBody = Omit<Showcase, "serverNow">;

interface ShowcaseSource {
  competition: {
    slug: string;
    name: string;
    status: CompetitionStatus;
    isRehearsal: boolean;
    firstDayOn: string | null;
    secondDayOn: string | null;
    bettingEnabled: boolean;
    showCaptains: boolean;
    showStandings: boolean;
  };
  teams: ReadonlyArray<PublicTeam & { id: string }>;
  standings: Record<
    "overall" | "day1" | "day2",
    ReadonlyArray<{
      teamId: string;
      rank: number;
      points: number;
      played: number;
      wins: number;
      draws: number;
      losses: number;
    }>
  >;
  rotations: Record<
    "current" | "next",
    {
      day: number;
      number: number;
      status: RotationStatus;
      plannedSeconds: number;
      startsAt: Date | null;
      endsAt: Date | null;
      matchups: ReadonlyArray<{
        base: { name: string; kind: BaseKind; location: string | null };
        teamA: { id: string };
        teamB: { id: string };
        outcome: Outcome | null;
        /** Con poderes, el resultado oficial (ADR-098); la vitrina publica este. */
        official?: Outcome | null;
      }>;
    } | null
  >;
  announcements: ReadonlyArray<{
    id: string;
    message: string;
    level: (typeof ANNOUNCEMENT_LEVELS)[number];
    createdAt: Date;
  }>;
  markets: ReadonlyArray<{
    id: string;
    title: string;
    status: MarketStatus;
    closesAt: Date | null;
    winnerTeamId: string | null;
    options: readonly string[];
    pools: ReadonlyMap<string, number>;
  }>;
  balances: ReadonlyMap<string, number>;
  /** Solo nombres: la vitrina nunca recibe el celular. */
  captains: ReadonlyArray<{ teamId: string; position: number; name: string }>;
}

type TeamLookup = (id: string) => PublicTeam;

function toRotation(
  source: NonNullable<ShowcaseSource["rotations"]["current"]>,
  teamOf: TeamLookup,
): NonNullable<Showcase["currentRotation"]> {
  return {
    day: source.day === 2 ? 2 : 1,
    number: source.number,
    status: source.status,
    plannedSeconds: source.plannedSeconds,
    startsAt: source.startsAt?.toISOString() ?? null,
    endsAt: source.endsAt?.toISOString() ?? null,
    matchups: source.matchups.map((matchup) => ({
      base: matchup.base,
      teamA: teamOf(matchup.teamA.id),
      teamB: teamOf(matchup.teamB.id),
      outcome: matchup.outcome === null ? null : (matchup.official ?? matchup.outcome),
    })),
  };
}

function toBetting(source: ShowcaseSource, teamOf: TeamLookup): Showcase["betting"] {
  if (!source.competition.bettingEnabled) return { enabled: false, markets: [], balances: [] };
  return {
    enabled: true,
    markets: source.markets.flatMap((market) =>
      market.status === "DRAFT"
        ? []
        : [
            {
              id: market.id,
              title: market.title,
              state: market.status,
              closesAt: market.closesAt?.toISOString() ?? null,
              winner: market.winnerTeamId ? teamOf(market.winnerTeamId).number : null,
              options: market.options.map((teamId) => ({
                ...teamOf(teamId),
                pool: market.pools.get(teamId) ?? 0,
              })),
            },
          ],
    ),
    balances: [...source.balances]
      .map(([teamId, balance]) => ({ ...teamOf(teamId), balance }))
      .sort((x, y) => y.balance - x.balance || x.number - y.number),
  };
}

/** Los nombres de los capitanes por número de equipo, en el orden de la hoja. */
function toCaptains({ teams, captains }: ShowcaseSource): Showcase["captains"] {
  return [...teams]
    .sort((x, y) => x.number - y.number)
    .flatMap(({ id, number }) => {
      const own = captains
        .filter((captain) => captain.teamId === id)
        .sort((x, y) => x.position - y.position);
      return own.length > 0 ? [{ number, names: own.map((captain) => captain.name) }] : [];
    });
}

/** Arma la vitrina sin `serverNow`, que se estampa en cada respuesta. `null` si no es pública. */
export function toShowcase(source: ShowcaseSource): ShowcaseBody | null {
  const { competition, rotations } = source;
  if (competition.status === "DRAFT") return null;
  const teamOf = publicTeamLookup(source.teams);
  const standings = (scope: keyof ShowcaseSource["standings"]) =>
    competition.showStandings
      ? source.standings[scope].map(({ teamId, ...row }) => ({ ...teamOf(teamId), ...row }))
      : [];
  return {
    version: SHOWCASE_VERSION,
    competition: {
      slug: competition.slug,
      name: competition.name,
      status: competition.status,
      rehearsal: competition.isRehearsal,
      days: { 1: competition.firstDayOn, 2: competition.secondDayOn },
    },
    standings: {
      overall: standings("overall"),
      day1: standings("day1"),
      day2: standings("day2"),
    },
    currentRotation: rotations.current && toRotation(rotations.current, teamOf),
    nextRotation: rotations.next && toRotation(rotations.next, teamOf),
    announcements: source.announcements.map((item) => ({
      id: item.id,
      message: item.message,
      level: item.level,
      createdAt: item.createdAt.toISOString(),
    })),
    betting: toBetting(source, teamOf),
    captains: competition.showCaptains ? toCaptains(source) : [],
    standingsHidden: !competition.showStandings,
    teams: source.teams.map(({ id }) => teamOf(id)).sort((x, y) => x.number - y.number),
  };
}
