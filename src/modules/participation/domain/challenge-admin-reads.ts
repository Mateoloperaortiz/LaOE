import { and, asc, count, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Page, PageRequest } from "@/db/rows";
import type { Executor } from "@/db/tx";
import { getPeopleByIds, personNameOf } from "@/modules/people";
import { groupBy } from "@/shared/lib/group-by";
import type { BoosterKind, ChallengeKind, ChallengeState } from "../gamification-types";
import {
  boosterItem,
  challenge,
  challengeEvidenceFile,
  challengeParticipation,
  occasion,
  reward,
} from "../schema";
import type { ChallengeRow, ParticipationRow } from "./challenge-participation";
import { type ChallengeQuestionRow, questionsOf } from "./challenges";
import { challengeState } from "./gamification-pure";
import type { RewardRow } from "./rewards";

type EvidenceFileRow = typeof challengeEvidenceFile.$inferSelect;

// Lecturas del admin.

interface ChallengeAdminRow extends ChallengeRow {
  state: ChallengeState;
  participants: number;
  pending: number;
}

export async function listChallengesAdmin(
  params: PageRequest & {
    termId?: string | undefined;
    state?: ChallengeState | undefined;
    kind?: ChallengeKind | undefined;
  },
): Promise<Page<ChallengeAdminRow>> {
  const now = new Date();
  const rows = await getDb()
    .select({
      row: challenge,
      participants: count(challengeParticipation.id),
      pending: sql<number>`count(${challengeParticipation.id}) filter (where ${challengeParticipation.status} = 'PENDING')::int`,
    })
    .from(challenge)
    .leftJoin(challengeParticipation, eq(challengeParticipation.challengeId, challenge.id))
    .where(
      and(
        params.termId ? eq(challenge.termId, params.termId) : undefined,
        params.kind ? eq(challenge.kind, params.kind) : undefined,
      ),
    )
    .groupBy(challenge.id)
    .orderBy(desc(challenge.opensAt));
  const filtered = rows
    .map(({ row, participants, pending }) => ({
      ...row,
      state: challengeState(row, now),
      participants,
      pending,
    }))
    .filter((row) => !params.state || row.state === params.state);
  const start = (params.page - 1) * params.pageSize;
  return { rows: filtered.slice(start, start + params.pageSize), total: filtered.length };
}

export interface AdminParticipantRow {
  participation: ParticipationRow;
  personId: string;
  personName: string;
  reward: RewardRow | null;
  boosterKind: BoosterKind | null;
  files: EvidenceFileRow[];
}

/** Participaciones con nombre, premio, booster y evidencias: la fila de la consola y la revisión. */
export async function listParticipantRows(
  exec: Executor,
  where: SQL | undefined,
): Promise<AdminParticipantRow[]> {
  const rows = await exec
    .select({
      participation: challengeParticipation,
      reward,
      boosterKind: boosterItem.kind,
    })
    .from(challengeParticipation)
    .leftJoin(reward, eq(reward.id, challengeParticipation.rewardId))
    .leftJoin(boosterItem, eq(boosterItem.id, reward.boosterItemId))
    .where(where)
    .orderBy(asc(challengeParticipation.submittedAt));
  if (rows.length === 0) {
    return [];
  }
  const [people, files] = await Promise.all([
    getPeopleByIds(rows.map((row) => row.participation.personId)),
    exec
      .select()
      .from(challengeEvidenceFile)
      .where(
        inArray(
          challengeEvidenceFile.participationId,
          rows.map((row) => row.participation.id),
        ),
      )
      .orderBy(asc(challengeEvidenceFile.ordinal)),
  ]);
  const filesByParticipation = groupBy(files, (file) => file.participationId);
  return rows.map((row) => ({
    ...row,
    personId: row.participation.personId,
    personName: personNameOf(people, row.participation.personId),
    files: filesByParticipation.get(row.participation.id) ?? [],
  }));
}

export async function getChallengeAdmin(id: string): Promise<{
  challenge: ChallengeRow & { state: ChallengeState };
  questions: ChallengeQuestionRow[];
  occasion: {
    id: string;
    title: string;
    publicId: string;
    startsAt: Date;
    points: number;
  } | null;
  participants: AdminParticipantRow[];
} | null> {
  const db = getDb();
  const [row] = await db.select().from(challenge).where(eq(challenge.id, id)).limit(1);
  if (!row) {
    return null;
  }
  const [questions, occasionRow, participants] = await Promise.all([
    questionsOf(db, id),
    row.occasionId
      ? db
          .select({
            id: occasion.id,
            title: occasion.title,
            publicId: occasion.publicId,
            startsAt: occasion.startsAt,
            points: occasion.points,
          })
          .from(occasion)
          .where(eq(occasion.id, row.occasionId))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : null,
    listParticipantRows(db, eq(challengeParticipation.challengeId, id)),
  ]);
  return {
    challenge: { ...row, state: challengeState(row, new Date()) },
    questions,
    occasion: occasionRow,
    participants,
  };
}
