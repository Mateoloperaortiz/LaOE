import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import {
  appointment,
  committeeMembership,
  committeeRoleAssignment,
  membership,
  person,
} from "../schema";

export function listMarketingDirectors(
  committeeId: string,
  termId: string,
  exec: Executor = getDb(),
) {
  return exec
    .select({ id: committeeRoleAssignment.id, personId: person.id, name: person.fullName })
    .from(committeeRoleAssignment)
    .innerJoin(
      committeeMembership,
      eq(committeeMembership.id, committeeRoleAssignment.membershipId),
    )
    .innerJoin(membership, eq(membership.personId, committeeRoleAssignment.personId))
    .innerJoin(person, eq(person.id, committeeRoleAssignment.personId))
    .where(
      and(
        eq(committeeRoleAssignment.roleCode, "MERCADEO"),
        eq(committeeRoleAssignment.committeeId, committeeId),
        eq(committeeRoleAssignment.termId, termId),
        isNull(committeeRoleAssignment.endedAt),
        isNull(committeeMembership.leftAt),
        isNull(person.anonymizedAt),
        inArray(membership.status, ["ACTIVE", "HONORARY"]),
      ),
    )
    .orderBy(asc(person.fullName));
}

/** Direcciones elegibles para formación, incluso en codirección (ADR-222). */
export async function marketingParticipants(termId: string, exec: Executor = getDb()) {
  const eligible = and(
    inArray(membership.status, ["ACTIVE", "HONORARY"]),
    isNull(person.anonymizedAt),
  );
  const committees = await exec
    .selectDistinct({ id: person.id })
    .from(committeeRoleAssignment)
    .innerJoin(
      committeeMembership,
      eq(committeeMembership.id, committeeRoleAssignment.membershipId),
    )
    .innerJoin(person, eq(person.id, committeeRoleAssignment.personId))
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(
      and(
        eq(committeeRoleAssignment.termId, termId),
        eq(committeeRoleAssignment.roleCode, "MERCADEO"),
        isNull(committeeRoleAssignment.endedAt),
        isNull(committeeMembership.leftAt),
        eligible,
      ),
    );
  const editions = await exec
    .selectDistinct({ id: person.id })
    .from(appointment)
    .innerJoin(person, eq(person.id, appointment.personId))
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(
      and(
        eq(appointment.termId, termId),
        eq(appointment.kind, "MACROEVENT_DIRECTOR"),
        eq(appointment.roleCode, "MERCADEO"),
        eligible,
      ),
    );
  return { committee: committees.map((row) => row.id), macro: editions.map((row) => row.id) };
}
