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
import { OPERATING_STATUSES } from "./access-pure";

const isEligible = and(inArray(membership.status, OPERATING_STATUSES), isNull(person.anonymizedAt));

/** Dirige el Mercadeo de un comité en el término, con el cargo y la pertenencia vivos. */
const directsMarketing = (termId: string) =>
  and(
    eq(committeeRoleAssignment.termId, termId),
    eq(committeeRoleAssignment.roleCode, "MERCADEO"),
    isNull(committeeRoleAssignment.endedAt),
    isNull(committeeMembership.leftAt),
    isEligible,
  );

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
    .where(and(eq(committeeRoleAssignment.committeeId, committeeId), directsMarketing(termId)))
    .orderBy(asc(person.fullName));
}

/** Direcciones elegibles para formación, incluso en codirección (ADR-222). */
export async function marketingParticipants(termId: string, exec: Executor = getDb()) {
  const committeeDirectors = await exec
    .selectDistinct({ id: person.id })
    .from(committeeRoleAssignment)
    .innerJoin(
      committeeMembership,
      eq(committeeMembership.id, committeeRoleAssignment.membershipId),
    )
    .innerJoin(person, eq(person.id, committeeRoleAssignment.personId))
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(directsMarketing(termId));
  const macroeventDirectors = await exec
    .selectDistinct({ id: person.id })
    .from(appointment)
    .innerJoin(person, eq(person.id, appointment.personId))
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(
      and(
        eq(appointment.termId, termId),
        eq(appointment.kind, "MACROEVENT_DIRECTOR"),
        eq(appointment.roleCode, "MERCADEO"),
        isEligible,
      ),
    );
  return {
    committee: committeeDirectors.map((row) => row.id),
    macro: macroeventDirectors.map((row) => row.id),
  };
}
