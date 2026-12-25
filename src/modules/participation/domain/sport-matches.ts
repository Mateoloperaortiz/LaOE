import { and, asc, desc, eq, gte, inArray, isNull, lt, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type Executor, runCommand, type Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { sportsMatchUpdated } from "@/domain-events/participation";
import {
  canParticipate,
  getPeopleByIds,
  listLiveConsentHolders,
  listMemberAgendaScopes,
  personNameOf,
} from "@/modules/people";
import { getLatestVersionedAuditFact } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { SportMatch, SportScore } from "@/shared/sport-match";
import { sportSurfaceTitle } from "@/shared/sport-surface";
import { occasion, sportMatchBoard, sportMatchFollower } from "../schema";

const pointsSchema = z.number().int().min(0).max(999);
const scoreSchema = z.object({
  home: pointsSchema,
  away: pointsSchema,
  period: z.string().trim().max(40),
  homeSets: pointsSchema.nullable(),
  awaySets: pointsSchema.nullable(),
});
export const sportMatchCommand = z.object({
  id: z.string().min(1).max(128),
  action: z.enum([
    "claim",
    "release",
    "start",
    "point-home",
    "point-away",
    "undo-point",
    "score",
    "finish",
    "follow",
    "unfollow",
  ]),
  version: z.number().int().nonnegative(),
  score: scoreSchema.optional(),
});
type Command = z.infer<typeof sportMatchCommand>;
type Scope = Awaited<ReturnType<typeof listMemberAgendaScopes>>[number];
const published = and(
  eq(occasion.kind, "ACTIVITY"),
  eq(occasion.category, "ATHLETIC_MATCH"),
  inArray(occasion.status, ["OPEN", "CLOSED"]),
);

export class SportMatchError extends DomainError {
  constructor(
    public readonly status: 403 | 404 | 409 | 422,
    message: string,
  ) {
    super(message);
  }
}

function readRows(exec: Executor, personId: string | null) {
  return exec
    .select({
      id: occasion.id,
      title: occasion.title,
      sport: occasion.sport,
      opponent: occasion.opponent,
      scoreMode: occasion.scoreMode,
      location: occasion.location,
      startsAt: occasion.startsAt,
      termId: occasion.termId,
      newMembersOnly: occasion.newMembersOnly,
      committeeId: occasion.committeeId,
      reporterId: sportMatchBoard.reporterId,
      status: sportMatchBoard.status,
      score: sportMatchBoard.score,
      version: sportMatchBoard.version,
      follower: sportMatchFollower.personId,
    })
    .from(occasion)
    .leftJoin(sportMatchBoard, eq(sportMatchBoard.matchId, occasion.id))
    .leftJoin(
      sportMatchFollower,
      and(
        eq(sportMatchFollower.matchId, occasion.id),
        eq(sportMatchFollower.personId, personId ?? ""),
      ),
    );
}
type MatchRow = Awaited<ReturnType<typeof readRows>>[number];

function isVisible(row: MatchRow, scope: Scope) {
  return (
    (!row.newMembersOnly || scope.firstTermId === row.termId) &&
    (!row.committeeId ||
      (row.committeeId === scope.committeeId && row.termId === scope.committeeTermId))
  );
}

function toSportMatch(row: MatchRow, scope?: Scope): SportMatch {
  return {
    id: row.id,
    title: row.title,
    sport: row.sport,
    opponent: row.opponent,
    scoreMode: row.scoreMode,
    location: row.location,
    startsAt: row.startsAt.toISOString(),
    status: row.status ?? "scheduled",
    score: row.score ? scoreSchema.parse(row.score) : null,
    version: row.version ?? 0,
    claimed: row.reporterId !== null,
    mine: !!scope && row.reporterId === scope.personId,
    canReport: canParticipate(scope?.status),
    following: row.follower !== null,
  };
}

async function readMatch(exec: Executor, id: string, personId: string | null) {
  const [row] = await readRows(exec, personId).where(and(published, eq(occasion.id, id)));
  return row;
}

const scoreActions = [
  "sport-match.start",
  "sport-match.point-home",
  "sport-match.point-away",
  "sport-match.undo-point",
  "sport-match.score",
  "sport-match.finish",
];

function pointSide(action: string | undefined) {
  if (action === "sport-match.point-home") return "home";
  if (action === "sport-match.point-away") return "away";
  return null;
}

async function withReportDetail(
  match: SportMatch,
  reporterId: string | null,
  exec: Executor,
): Promise<SportMatch> {
  const [people, last] = await Promise.all([
    getPeopleByIds(reporterId ? [reporterId] : [], exec),
    match.score &&
      getLatestVersionedAuditFact("occasion", match.id, scoreActions, match.version, exec),
  ]);
  return {
    ...match,
    reporterName: (reporterId && personNameOf(people, reporterId)) || null,
    scoreUpdatedAt: last?.at.toISOString() ?? null,
    lastPointSide:
      match.mine && match.canReport && match.status === "live" ? pointSide(last?.action) : null,
  };
}

export async function getSportMatch(id: string, personId: string) {
  const [row, scopes] = await Promise.all([
    readMatch(getDb(), id, personId),
    listMemberAgendaScopes([personId]),
  ]);
  const scope = row && scopes.find((s) => isVisible(row, s));
  return row && scope ? withReportDetail(toSportMatch(row, scope), row.reporterId, getDb()) : null;
}

function audienceWhere(scopes: Scope[], member: Scope) {
  const committees = scopes.flatMap(({ committeeId, committeeTermId }) =>
    committeeId && committeeTermId
      ? [and(eq(occasion.termId, committeeTermId), eq(occasion.committeeId, committeeId))]
      : [],
  );
  return and(
    published,
    or(eq(occasion.newMembersOnly, false), eq(occasion.termId, member.firstTermId)),
    or(isNull(occasion.committeeId), ...committees),
  );
}

/** Únicamente partidos programados: el widget compartido no recibe la ficha personal de seguimiento. */
export async function listSportWidgetFixtures(personId: string) {
  const now = new Date();
  const scopes = await listMemberAgendaScopes([personId]);
  const member = scopes[0];
  if (!member) return [];
  const rows = await getDb()
    .select({
      id: occasion.id,
      title: occasion.title,
      opponent: occasion.opponent,
      sport: occasion.sport,
      location: occasion.location,
      startsAt: occasion.startsAt,
    })
    .from(occasion)
    .leftJoin(sportMatchBoard, eq(sportMatchBoard.matchId, occasion.id))
    .where(
      and(
        audienceWhere(scopes, member),
        gte(occasion.startsAt, now),
        or(isNull(sportMatchBoard.status), eq(sportMatchBoard.status, "scheduled")),
      ),
    )
    .orderBy(asc(occasion.startsAt), asc(occasion.id))
    .limit(20);
  return rows.map((row) => ({
    id: row.id,
    title: sportSurfaceTitle(row, t),
    detail: [row.sport, row.location].filter(Boolean).join(" · "),
    startsAt: Math.floor(row.startsAt.getTime() / 1000),
  }));
}

export async function listSportMatches(personId: string): Promise<SportMatch[]> {
  const now = new Date();
  const db = getDb();
  const scopes = await listMemberAgendaScopes([personId]);
  const member = scopes[0];
  if (!member) return [];
  const allowed = audienceWhere(scopes, member);
  const query = (condition: SQL | undefined) =>
    readRows(db, personId).where(and(allowed, condition));
  const [live, upcoming, recent, followed] = await Promise.all([
    query(eq(sportMatchBoard.status, "live")).orderBy(asc(occasion.startsAt)),
    query(gte(occasion.startsAt, now)).orderBy(asc(occasion.startsAt)).limit(60),
    query(lt(occasion.startsAt, now)).orderBy(desc(occasion.startsAt)).limit(30),
    query(eq(sportMatchFollower.personId, personId)).orderBy(desc(occasion.startsAt)),
  ]);
  const matches = new Map<string, SportMatch>();
  for (const row of [...live, ...upcoming, ...recent, ...followed]) {
    if (!matches.has(row.id)) matches.set(row.id, toSportMatch(row, member));
  }
  return [...matches.values()];
}

/** Al despachar, comprueba el alcance actual. El trabajo de red decide cómo terminar una actividad cancelada. */
export async function getSportMatchDelivery(
  matchId: string,
): Promise<{ match: SportMatch | null; followerIds: string[] }> {
  const db = getDb();
  const [row, followers] = await Promise.all([
    readMatch(db, matchId, null),
    db
      .select({ id: sportMatchFollower.personId })
      .from(sportMatchFollower)
      .where(eq(sportMatchFollower.matchId, matchId)),
  ]);
  const ids = followers.map((f) => f.id);
  const [scopes, consent] = await Promise.all([
    listMemberAgendaScopes(ids),
    listLiveConsentHolders(ids, "MEMBERSHIP"),
  ]);
  return {
    match: row ? toSportMatch(row) : null,
    followerIds: [
      ...new Set(
        scopes
          .filter((s) => consent.has(s.personId) && (!row || isVisible(row, s)))
          .map((s) => s.personId),
      ),
    ],
  };
}

function checkedScore(mode: SportMatch["scoreMode"], score: SportScore | undefined): SportScore {
  if (
    !score ||
    (mode === "sets") !== (score.homeSets !== null) ||
    (mode === "sets") !== (score.awaySets !== null)
  )
    throw new SportMatchError(422, t("T-5256"));
  return score;
}

function zeros(mode: SportMatch["scoreMode"]): SportScore {
  const sets = mode === "sets" ? 0 : null;
  return { home: 0, away: 0, homeSets: sets, awaySets: sets, period: "" };
}

async function changeFollow(tx: Tx, match: SportMatch, personId: string, follow: boolean) {
  if (follow === match.following) return;
  if (!follow) {
    await tx
      .delete(sportMatchFollower)
      .where(
        and(eq(sportMatchFollower.matchId, match.id), eq(sportMatchFollower.personId, personId)),
      );
    return;
  }
  if (match.status === "final") throw new SportMatchError(409, t("T-5253"));
  await tx.insert(sportMatchFollower).values({ matchId: match.id, personId });
}

/** Suma un punto al lado que dice la acción, o quita el último que se anotó. */
async function countPoint(
  tx: Tx,
  match: SportMatch,
  action: "point-home" | "point-away" | "undo-point",
): Promise<SportScore> {
  const { score } = match;
  if (match.status !== "live" || !score) throw new SportMatchError(409, t("T-5253"));
  if (action === "undo-point") {
    const last = await getLatestVersionedAuditFact(
      "occasion",
      match.id,
      scoreActions,
      match.version,
      tx,
    );
    const side = pointSide(last?.action);
    if (!side || score[side] < 1) throw new SportMatchError(409, t("T-5252"));
    return { ...score, [side]: score[side] - 1 };
  }
  const side = action === "point-home" ? "home" : "away";
  if (score[side] >= 999) throw new SportMatchError(422, t("T-5232"));
  return { ...score, [side]: score[side] + 1 };
}

/** Cómo queda el tablero después de la acción de quien reporta, o el error de por qué no se puede. */
async function nextBoard(
  tx: Tx,
  match: SportMatch,
  personId: string,
  input: Command,
): Promise<{ status: SportMatch["status"]; score: SportScore | null; reporterId: string | null }> {
  const { status, score } = match;
  const { action } = input;
  if (action === "claim") {
    if (match.claimed) throw new SportMatchError(409, t("T-5252"));
    return { status, score, reporterId: personId };
  }
  if (!match.mine) throw new SportMatchError(403, t("T-5254"));
  if (action === "release") {
    if (status !== "scheduled") throw new SportMatchError(409, t("T-5253"));
    return { status, score, reporterId: null };
  }
  if (Date.parse(match.startsAt) > Date.now()) throw new SportMatchError(422, t("T-5255"));
  const board = { status, reporterId: personId };
  if (action === "start") {
    if (status !== "scheduled") throw new SportMatchError(409, t("T-5253"));
    return { ...board, status: "live", score: zeros(match.scoreMode) };
  }
  if (action === "point-home" || action === "point-away" || action === "undo-point") {
    return { ...board, score: await countPoint(tx, match, action) };
  }
  if (action === "score" && status !== "live") throw new SportMatchError(409, t("T-5253"));
  return {
    ...board,
    status: action === "finish" ? "final" : status,
    score: checkedScore(match.scoreMode, input.score),
  };
}

export async function changeSportMatchAs(
  actor: Actor & { personId: string },
  input: Command,
): Promise<SportMatch> {
  // La barrera es la fila de la ocasión, que siempre existe, incluso antes de la primera candidatura.
  return runCommand(actor, async (ctx) => {
    const tx = ctx.tx;
    const [locked] = await tx
      .select({ id: occasion.id })
      .from(occasion)
      .where(and(published, eq(occasion.id, input.id)))
      .for("update");
    const row = locked && (await readMatch(tx, locked.id, actor.personId));
    const scopes = await listMemberAgendaScopes([actor.personId], tx);
    const scope = row && scopes.find((s) => isVisible(row, s));
    if (!row || !scope) throw new SportMatchError(404, t("T-032"));
    const match = toSportMatch(row, scope);
    if (input.action === "follow" || input.action === "unfollow") {
      const following = input.action === "follow";
      await changeFollow(tx, match, actor.personId, following);
      return withReportDetail({ ...match, following }, row.reporterId, tx);
    }
    if (!match.canReport) throw new SportMatchError(403, t("T-412"));
    if (input.version !== match.version) throw new SportMatchError(409, t("T-5252"));
    if (match.status === "final") throw new SportMatchError(409, t("T-5253"));
    const { status, score, reporterId } = await nextBoard(tx, match, actor.personId, input);
    const version = match.version + 1;
    const state = { status, score, reporterId, version };
    await tx
      .insert(sportMatchBoard)
      .values({ matchId: row.id, ...state })
      .onConflictDoUpdate({ target: sportMatchBoard.matchId, set: state });
    await ctx.audit({
      action: `sport-match.${input.action}`,
      entityType: "occasion",
      entityId: row.id,
      before: { status: match.status, score: match.score, version: match.version },
      after: { status, score, version },
    });
    if (input.action !== "claim" && input.action !== "release") {
      await ctx.emit(eventOf(sportsMatchUpdated, { matchId: row.id, version }));
    }
    return withReportDetail(
      {
        ...match,
        status,
        score,
        claimed: reporterId !== null,
        mine: reporterId === actor.personId,
        version,
      },
      reporterId,
      tx,
    );
  });
}
