import { and, count, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { CommandContext, Executor } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { termPointsClosed } from "@/domain-events/participation";
import { type ActiveMemberRef, listActiveMemberRefs, listAllCommittees } from "@/modules/people";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { CommitteeStanding } from "../committee-ranking-types";
import type { GamerRankingMetric } from "../gamer-types";
import type { PresenceRecognitionSnapshot } from "../presence-types";
import { checkIn, occasion, pointEntry, termStanding } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { storedCommitteeRanking } from "./committee-snapshot";
import { rankGamerFromMembers } from "./gamer";
import { gamerSnapshotStats, standingGamer, storedGamerMetric } from "./gamer-snapshot";
import { ghPointCondition } from "./ledger-classification";
import { rankCurrentCommittees, rankPeopleFromMembers } from "./rankings";
import { countPendingGamification, countTermParticipations } from "./rewards";

// Cierre de puntos del término (ADR-004, ADR-035): snapshot de los tableros con ids y nombres
// congelados; el término se estampa en `terms` dentro de la misma transacción.

const standingPerson = z.object({
  rank: z.number().int(),
  personId: z.string(),
  name: z.string(),
  total: z.number().int(),
});
const standingStats = z
  .object({
    activeMembers: z.number().int(),
    newMembers: z.number().int(),
    occasions: z.number().int(),
    checkIns: z.number().int(),
    pointsAwarded: z.number().int(),
    // ADR-067: retos completados y puntos entregados por boosters y campañas.
    challengesCompleted: z.number().int().optional(),
    boostPoints: z.number().int().optional(),
    committeeRankingMetric: z.enum(["ATTENDANCE", "COMBINED"]).default("ATTENDANCE"),
    ...gamerSnapshotStats.shape,
  })
  .passthrough();

type StandingPerson = z.infer<typeof standingPerson>;
type StandingCommittee = CommitteeStanding;
type StandingStats = z.infer<typeof standingStats> & {
  gamerRankingMetric: GamerRankingMetric | null;
};

interface TermStandingView {
  termId: string;
  topNew: StandingPerson[];
  topVeteran: StandingPerson[];
  topCommittees: StandingCommittee[];
  topGamer: z.infer<typeof standingGamer>[];
  stats: StandingStats;
  createdAt: Date;
}

const TOP_SIZE = 10;

async function sumPoints(exec: Executor, termId: string, condition: SQL | undefined) {
  const [row] = await exec
    .select({ total: sql<number>`coalesce(sum(${pointEntry.points}), 0)::int` })
    .from(pointEntry)
    .where(and(eq(pointEntry.termId, termId), condition));
  return row?.total ?? 0;
}

async function termTotals(exec: Executor, termId: string) {
  const [occasions] = await exec
    .select({ n: count() })
    .from(occasion)
    .where(and(eq(occasion.termId, termId), ne(occasion.status, "CANCELLED")));
  const termOccasions = exec
    .select({ id: occasion.id })
    .from(occasion)
    .where(eq(occasion.termId, termId));
  const [approved] = await exec
    .select({ n: count() })
    .from(checkIn)
    .where(and(inArray(checkIn.occasionId, termOccasions), approvedCompleteAttendanceCondition()));
  return {
    occasions: occasions?.n ?? 0,
    checkIns: approved?.n ?? 0,
    pointsAwarded: await sumPoints(exec, termId, ghPointCondition),
    challengesCompleted: await countTermParticipations(exec, termId, "COMPLETED"),
    boostPoints: await sumPoints(exec, termId, eq(pointEntry.kind, "BOOST")),
  };
}

/** Agregados definitivos, dentro de la transacción que mantiene el término bloqueado. */
export async function buildStanding(
  termId: string,
  context?: {
    exec: Executor;
    members: readonly ActiveMemberRef[];
    gamerMembers?: readonly ActiveMemberRef[];
    presenceRecognitions?: PresenceRecognitionSnapshot[];
    evaluatedAt?: Date;
    committees: readonly { id: string; name: string; status: "ACTIVE" | "INACTIVE" | "ON_TRIAL" }[];
  },
): Promise<Omit<TermStandingView, "termId" | "createdAt">> {
  // La migración histórica también consume esta lectura fuera de un comando. El cierre siempre
  // pasa contexto completo para no abrir conexiones del pool dentro de su transacción.
  if (!context) {
    const [members, gamerMembers, committees] = await Promise.all([
      listActiveMemberRefs(),
      listActiveMemberRefs(true),
      listAllCommittees(),
    ]);
    context = { exec: getDb(), members, gamerMembers, committees };
  }
  const { exec: db, members, committees } = context;
  const newMembers = await rankPeopleFromMembers(db, termId, "NEW", members);
  const veterans = await rankPeopleFromMembers(db, termId, "VETERAN", members);
  const gamers = await rankGamerFromMembers(db, termId, context.gamerMembers ?? members);
  // El cierre pasa los comités releídos tras su barrera, por la misma conexión (ADR-136).
  const term = await getTerm(termId, db);
  if (!term) throw new Error("No existe el término del cierre");
  const committeeRanking = await rankCurrentCommittees(
    term,
    db,
    new Set(committees.filter((item) => item.status !== "INACTIVE").map((item) => item.id)),
    context.evaluatedAt,
  );
  const committeeName = new Map(committees.map((item) => [item.id, item.name]));
  const totals = await termTotals(db, termId);
  const top = (rows: typeof newMembers) =>
    rows
      .filter((item) => item.total > 0)
      .slice(0, TOP_SIZE)
      .map((item) => ({
        rank: item.rank,
        personId: item.row.personId,
        name: item.row.anonymized ? t("T-223") : item.row.name,
        total: item.total,
      }));
  return {
    topNew: top(newMembers),
    topVeteran: top(veterans),
    topGamer: gamers.slice(0, TOP_SIZE).map((item) => ({
      rank: item.rank,
      personId: item.personId,
      name: item.anonymized ? t("T-223") : item.name,
      points: item.points,
      participations: item.participations,
      activeDays: item.activeDays,
    })),
    topCommittees: committeeRanking.map((item) => ({
      ...item.row,
      rank: item.rank,
      name: committeeName.get(item.row.committeeId) ?? "",
    })),
    stats: {
      activeMembers: members.length,
      newMembers: members.filter((member) => member.firstTermId === termId).length,
      ...totals,
      committeeRankingMetric: "COMBINED",
      gamerParticipants: gamers.length,
      gamerParticipations: gamers.reduce((sum, item) => sum + item.participations, 0),
      gamerPlayers: gamers.length,
      gamerRankingMetric: "POINTS",
      gamerPositions: gamers.map((item) => ({
        personId: item.personId,
        rank: item.rank,
        points: item.points,
        participations: item.participations,
        activeDays: item.activeDays,
      })),
      ...(context.presenceRecognitions
        ? { presenceRecognitions: context.presenceRecognitions }
        : {}),
    },
  };
}

/** Escribe el snapshot (una vez por término) y emite `term.points-closed`. Exige que no haya ocasiones abiertas. */
export async function writeTermStanding(
  ctx: CommandContext,
  termId: string,
  standing: Omit<TermStandingView, "termId" | "createdAt">,
  context: { openOccasions: number },
): Promise<{ id: string }> {
  if (context.openOccasions > 0) {
    throw new DomainError(t("T-646", { n: context.openOccasions }));
  }
  const [row] = await ctx.tx
    .insert(termStanding)
    .values({
      termId,
      topNew: standing.topNew,
      topVeteran: standing.topVeteran,
      topCommittees: standing.topCommittees,
      topGamer: standing.topGamer,
      stats: standing.stats,
    })
    .returning({ id: termStanding.id });
  if (!row) {
    throw new Error("No se pudo guardar el cierre");
  }
  await ctx.audit({
    action: "term.standing-written",
    entityType: "term_standing",
    entityId: row.id,
    after: { termId, stats: standing.stats },
  });
  await ctx.emit(eventOf(termPointsClosed, { termId }));
  return row;
}

export async function getTermStanding(termId: string): Promise<TermStandingView | null> {
  const [row] = await getDb()
    .select()
    .from(termStanding)
    .where(eq(termStanding.termId, termId))
    .limit(1);
  if (!row) {
    return null;
  }
  const stats = standingStats
    .catch({
      activeMembers: 0,
      newMembers: 0,
      occasions: 0,
      checkIns: 0,
      pointsAwarded: 0,
      committeeRankingMetric: "ATTENDANCE",
    })
    .parse(row.stats);
  const gamerStats = gamerSnapshotStats.parse(row.stats);
  return {
    termId: row.termId,
    topNew: z.array(standingPerson).catch([]).parse(row.topNew),
    topVeteran: z.array(standingPerson).catch([]).parse(row.topVeteran),
    topCommittees: storedCommitteeRanking(row.topCommittees),
    topGamer: z.array(standingGamer).catch([]).parse(row.topGamer),
    stats: { ...stats, ...gamerStats, gamerRankingMetric: storedGamerMetric(gamerStats) },
    createdAt: row.createdAt,
  };
}

/** La lista con el nombre de la persona borrado, o `undefined` si no hay nada que borrar. */
function scrubNames<Entry extends { personId: string; name: string }>(
  schema: z.ZodType<Entry>,
  stored: unknown,
  personId: string,
): Entry[] | undefined {
  const parsed = z.array(schema).safeParse(stored);
  const named = (item: Entry) => item.personId === personId && item.name !== t("T-223");
  if (!parsed.success || !parsed.data.some(named)) return undefined;
  return parsed.data.map((item) => (named(item) ? { ...item, name: t("T-223") } : item));
}

/** Al anonimizar a una persona, su nombre congelado en los standings pasa a T-223 (ADR-030). */
export async function scrubStandingName(personId: string): Promise<number> {
  const rows = await getDb().select().from(termStanding);
  let changed = 0;
  for (const row of rows) {
    const topNew = scrubNames(standingPerson, row.topNew, personId);
    const topVeteran = scrubNames(standingPerson, row.topVeteran, personId);
    const topGamer = scrubNames(standingGamer, row.topGamer, personId);
    if (topNew || topVeteran || topGamer) {
      await getDb()
        .update(termStanding)
        .set({ topNew, topVeteran, topGamer })
        .where(eq(termStanding.id, row.id));
      changed += 1;
    }
  }
  return changed;
}

/** Cifras del término antes de cerrar (resumen de /admin/cierre). */
export async function closingSummary(termId: string): Promise<{
  openOccasions: number;
  pendingCheckIns: number;
  pendingParticipations: number;
  reservedRewards: number;
  membersWithPoints: number;
  pointsAwarded: number;
}> {
  const db = getDb();
  const termOccasions = db
    .select({ id: occasion.id })
    .from(occasion)
    .where(eq(occasion.termId, termId));
  const [open] = await db
    .select({ n: count() })
    .from(occasion)
    .where(and(eq(occasion.termId, termId), eq(occasion.status, "OPEN")));
  const [pending] = await db
    .select({ n: count() })
    .from(checkIn)
    .where(and(inArray(checkIn.occasionId, termOccasions), eq(checkIn.status, "PENDING")));
  const [members] = await db
    .select({ n: sql<number>`count(distinct ${pointEntry.personId})::int` })
    .from(pointEntry)
    .where(and(eq(pointEntry.termId, termId), ghPointCondition));
  const pointsAwarded = await sumPoints(db, termId, ghPointCondition);
  return {
    openOccasions: open?.n ?? 0,
    pendingCheckIns: pending?.n ?? 0,
    ...(await countPendingGamification(termId, db)),
    membersWithPoints: members?.n ?? 0,
    pointsAwarded,
  };
}
