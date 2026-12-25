import { and, asc, eq, inArray, isNull, not, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { resembles } from "@/db/filters";
import { committeeMembership, membership, person } from "../schema";
import { liveCommitteeMembershipIn } from "./committees";
import { inCommittee } from "./persons";

/** Del más parecido al menos, y por nombre entre iguales. */
function byNameSimilarity(q: string) {
  return [sql`similarity(${person.fullName}, ${q}) desc`, asc(person.fullName)];
}

export interface EligibleMember {
  id: string;
  fullName: string;
  preferredName: string | null;
  /** Comités vivos que ya tiene en el término, para comparar con `committees.max`. */
  committeeCount: number;
}

/**
 * Miembros activos que no están en el comité este término, por parecido del nombre (`pg_trgm`) y
 * sin correo ni celular, con cuántos comités tienen ya.
 */
export async function searchEligibleMembers(
  committeeId: string,
  termId: string,
  q: string,
  limit = 8,
): Promise<EligibleMember[]> {
  const rows = await getDb()
    .select({
      id: person.id,
      fullName: person.fullName,
      preferredName: person.preferredName,
      committeeCount: sql<number>`(
        select count(*) from ${committeeMembership}
        where ${committeeMembership.personId} = ${person.id}
          and ${committeeMembership.termId} = ${termId}
          and ${committeeMembership.leftAt} is null
      )`.mapWith(Number),
    })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(
      and(
        eq(membership.status, "ACTIVE"),
        eq(person.stage, "MEMBER"),
        isNull(person.anonymizedAt),
        not(inCommittee(committeeId, termId)),
        resembles(person.fullName, q),
      ),
    )
    .orderBy(...byNameSimilarity(q))
    .limit(limit);
  return rows.map((row) => ({ ...row, fullName: row.fullName?.trim() ?? "" }));
}

interface CommitteeMemberMatch {
  id: string;
  fullName: string;
  committeeId: string;
}

/**
 * La gente de unos comités en un término, por nombre y sin correo, para la paleta ⌘K. El llamador ya
 * recortó los comités a su alcance (ADR-072); quien está en dos sale una vez por cada uno.
 */
export async function searchCommitteeMembers(
  q: string,
  committeeIds: string[],
  termId: string,
  limit = 8,
): Promise<CommitteeMemberMatch[]> {
  if (committeeIds.length === 0) {
    return [];
  }
  const rows = await getDb()
    .select({
      id: person.id,
      fullName: person.fullName,
      committeeId: committeeMembership.committeeId,
    })
    .from(committeeMembership)
    .innerJoin(person, eq(person.id, committeeMembership.personId))
    .where(
      and(
        inArray(committeeMembership.committeeId, committeeIds),
        liveCommitteeMembershipIn(termId),
        isNull(person.anonymizedAt),
        resembles(person.fullName, q),
      ),
    )
    .orderBy(...byNameSimilarity(q))
    .limit(limit);
  return rows.map((row) => ({ ...row, fullName: row.fullName?.trim() ?? "" }));
}
