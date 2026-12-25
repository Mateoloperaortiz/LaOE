import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@/shared/lib/errors";
import type { MarketStatus } from "./betting-pure";
import { GRANT_STATES, POWER_EFFECTS, POWER_TYPES } from "./powers-pure";
import { type PublicTeam, publicTeamLookup, publicTeamSchema } from "./public-team-pure";
import { type RouteStop, routeStopSchema } from "./route-pure";
import { DAYS } from "./schedule-pure";

// El hub de capitanes (ADR-096), sin I/O: la sesión es una cookie firmada del equipo, no de una
// persona, con la competencia, el equipo, cuándo se emitió su código y cuándo vence. Volver a emitir
// el código la invalida, porque cambia `codeIssuedAt`. El estado que ve DÍAS identifica a los equipos
// por número, nunca por id.

export const HUB_COOKIE = "oe_capitanes";
export const HUB_API_PATH = "/api/v1/the-games/hub";
export const HUB_SESSION_MS = 12 * 60 * 60_000;
export const HUB_MAX_FAILURES_PER_IP = 30;
export const HUB_FAILURE_WINDOW_MS = 15 * 60_000;
const HUB_VERSION = 1;
/** La versión vigente de las instrucciones del hub (ADR-099). El texto vive en DÍAS (D-042);
 *  cambiarlo sube la versión en los dos repos y cada equipo vuelve a aceptar. */
export const HUB_TERMS_VERSION = 2;

export interface HubSession {
  competitionId: string;
  teamId: string;
  /** `codeIssuedAt` del equipo, en milisegundos. */
  codeIssuedAt: number;
  expiresAt: number;
}

const SESSION_VERSION = "v1";

function signature(secret: string, payload: string): string {
  return createHmac("sha256", `competition-hub:${secret}`).update(payload).digest("base64url");
}

export function signHubSession(secret: string, session: HubSession): string {
  const payload = [
    SESSION_VERSION,
    session.competitionId,
    session.teamId,
    session.codeIssuedAt,
    session.expiresAt,
  ].join(".");
  return `${payload}.${signature(secret, payload)}`;
}

/** La sesión de la cookie, si está bien firmada y no ha vencido. */
export function readHubSession(
  secret: string,
  token: string | undefined,
  now: Date,
): HubSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 6 || parts[0] !== SESSION_VERSION) return null;
  const [, competitionId = "", teamId = "", issued = "", expires = "", signed = ""] = parts;
  const expected = Buffer.from(signature(secret, parts.slice(0, 5).join(".")));
  const actual = Buffer.from(signed);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const codeIssuedAt = Number(issued);
  const expiresAt = Number(expires);
  if (!competitionId || !teamId) return null;
  if (!Number.isSafeInteger(codeIssuedAt) || !Number.isSafeInteger(expiresAt)) return null;
  if (expiresAt <= now.getTime()) return null;
  return { competitionId, teamId, codeIssuedAt, expiresAt };
}

/** `SESSION`: la sesión del equipo ya no vale y el hub vuelve a pedir el código. */
export type HubBetRejection = "SESSION";

/** Un rechazo que no es por una regla de la apuesta (ADR-114): quien responde por HTTP elige el código
 *  de estado por `reason`, nunca por el texto. */
export class HubBetError extends DomainError {
  constructor(
    readonly reason: HubBetRejection,
    message: string,
  ) {
    super(message);
    this.name = "HubBetError";
  }
}

/** Los fallos recientes de una IP, sin los que ya salieron de la ventana. */
export function recentFailures(times: readonly number[], now: Date): number[] {
  const since = now.getTime() - HUB_FAILURE_WINDOW_MS;
  return times.filter((time) => time > since);
}

export const hubStateSchema = z.object({
  version: z.literal(HUB_VERSION),
  serverNow: z.iso.datetime(),
  competition: z.object({
    name: z.string(),
    rehearsal: z.boolean(),
    allowSelfBet: z.boolean(),
  }),
  team: publicTeamSchema,
  balance: z.number().int(),
  /** Solo las apuestas abiertas. */
  markets: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      closesAt: z.iso.datetime().nullable(),
      options: z.array(publicTeamSchema.extend({ pool: z.number().int(), own: z.boolean() })),
      myBet: z.object({ pick: z.number().int(), stake: z.number().int() }).nullable(),
    }),
  ),
  /** El recorrido del equipo en las dos jornadas (ADR-097). */
  route: z.array(routeStopSchema),
  /** Las tarjetas de poder del equipo (ADR-098), sin las anuladas: jornada, estado y, si se usó, dónde
   *  y con qué efecto. El capitán solo consulta. */
  powers: z.array(
    z.object({
      power: z.enum(POWER_TYPES),
      day: z.literal(DAYS),
      status: z.enum(GRANT_STATES).exclude(["VOIDED"]),
      use: z
        .object({
          rotation: z.number().int(),
          base: z.string(),
          rival: z.object({ number: z.number().int(), name: z.string() }),
          effect: z.enum(["PENDING", ...POWER_EFFECTS]),
        })
        .nullable(),
    }),
  ),
  /** Las apuestas del equipo, de la más nueva a la más vieja. */
  bets: z.array(
    z.object({
      marketId: z.string(),
      title: z.string(),
      pick: publicTeamSchema,
      stake: z.number().int(),
      result: z.enum(["PENDING", "WON", "LOST", "REFUNDED", "CANCELLED"]),
      /** Lo que recibió: el pago si acertó o la devolución; 0 si no. */
      amount: z.number().int(),
    }),
  ),
});
export type HubState = z.infer<typeof hubStateSchema>;

interface HubSource {
  competition: { name: string; isRehearsal: boolean; allowSelfBet: boolean };
  teamId: string;
  teams: ReadonlyArray<PublicTeam & { id: string }>;
  balance: number;
  markets: ReadonlyArray<{
    id: string;
    title: string;
    status: MarketStatus;
    closesAt: Date | null;
    winnerTeamId: string | null;
    options: readonly string[];
    pools: ReadonlyMap<string, number>;
    bets: ReadonlyArray<{ id: string; teamId: string; pickTeamId: string; stake: number }>;
  }>;
  returns: ReadonlyMap<string, { kind: "PAYOUT" | "REFUND"; amount: number }>;
  route: readonly RouteStop[];
  powers: HubState["powers"];
}

function betResult(
  status: MarketStatus,
  received: "PAYOUT" | "REFUND" | undefined,
): HubState["bets"][number]["result"] {
  if (status === "CANCELLED") return "CANCELLED";
  if (status !== "RESOLVED") return "PENDING";
  if (received === "PAYOUT") return "WON";
  return received === "REFUND" ? "REFUNDED" : "LOST";
}

/** Arma el estado del hub para el equipo de la sesión, sin `serverNow`. */
export function toHubState(source: HubSource): Omit<HubState, "serverNow"> {
  const teamOf = publicTeamLookup(source.teams);
  const markets = source.markets.map((market) => ({
    ...market,
    bet: market.bets.find((item) => item.teamId === source.teamId),
  }));
  return {
    version: HUB_VERSION,
    competition: {
      name: source.competition.name,
      rehearsal: source.competition.isRehearsal,
      allowSelfBet: source.competition.allowSelfBet,
    },
    team: teamOf(source.teamId),
    balance: source.balance,
    route: [...source.route],
    powers: [...source.powers],
    markets: markets
      .filter((market) => market.status === "OPEN")
      .map(({ bet, ...market }) => ({
        id: market.id,
        title: market.title,
        closesAt: market.closesAt?.toISOString() ?? null,
        options: market.options.map((teamId) => ({
          ...teamOf(teamId),
          pool: market.pools.get(teamId) ?? 0,
          own: teamId === source.teamId,
        })),
        myBet: bet ? { pick: teamOf(bet.pickTeamId).number, stake: bet.stake } : null,
      })),
    bets: markets.flatMap(({ bet, ...market }) => {
      if (!bet) return [];
      const received = source.returns.get(bet.id);
      return [
        {
          marketId: market.id,
          title: market.title,
          pick: teamOf(bet.pickTeamId),
          stake: bet.stake,
          result: betResult(market.status, received?.kind),
          amount: received?.amount ?? 0,
        },
      ];
    }),
  };
}
