import { and, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { appointment, committee, committeeMembership, membership, membershipTerm } from "../schema";
import type { MembershipStatus } from "./access-pure";
import { LIVE_COMMITTEE_STATUSES, liveCommitteeMembershipIn } from "./committees";
import { isNewMemberInTerm } from "./new-member-pure";

// Quién está en cada comité en un término y quién tiene cargo de junta o de GH.

/** Comités de la persona en un término, solo pertenencias vigentes (leftAt nulo). */
export async function listCommitteeIdsForPersonInTerm(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
): Promise<string[]> {
  const rows = await exec
    .select({ committeeId: committeeMembership.committeeId })
    .from(committeeMembership)
    .where(and(eq(committeeMembership.personId, personId), liveCommitteeMembershipIn(termId)));
  return rows.map((row) => row.committeeId);
}

export interface TermCommitteeMember {
  personId: string;
  committeeId: string;
  status: MembershipStatus;
  joinedAt: Date | null;
  leftAt: Date | null;
}

/** Pertenencias de un término con el estado de la membresía: los elegibles del score de comité (ADR-005, ADR-009). */
export async function listTermCommitteeMembers(
  termId: string,
  exec: Executor = getDb(),
  options: { liveCommitteesOnly?: boolean } = {},
): Promise<TermCommitteeMember[]> {
  return exec
    .select({
      personId: committeeMembership.personId,
      committeeId: committeeMembership.committeeId,
      status: membership.status,
      joinedAt: committeeMembership.joinedAt,
      leftAt: committeeMembership.leftAt,
    })
    .from(committeeMembership)
    .innerJoin(membership, eq(membership.personId, committeeMembership.personId))
    .where(
      and(
        eq(committeeMembership.termId, termId),
        options.liveCommitteesOnly
          ? inArray(
              committeeMembership.committeeId,
              exec
                .select({ id: committee.id })
                .from(committee)
                .where(inArray(committee.status, LIVE_COMMITTEE_STATUSES)),
            )
          : undefined,
      ),
    );
}

export interface TermRosterRow {
  personId: string;
  status: MembershipStatus;
  firstTermId: string;
  /** Prueba en todos los comités (fila de `membership_term` sin comité). */
  probation: boolean;
  /** Prueba fijada solo para este comité (ADR-060). */
  committeeProbation: boolean;
  /** Se reporta como activo aunque sea su primer término (Est. art. 5 par. 1; ADR-060). */
  reportAsVeteran: boolean;
  resumedNew: boolean;
  /** Nuevo para la permanencia (`isNewMemberInTerm`), que no es «ingresó en este término» (`firstTermId`). */
  isNew: boolean;
  committeeReportAsVeteran: boolean;
  committeeId: string;
  roleCode: string;
  transferredIn: boolean;
  joinedAt: Date | null;
  leftAt: Date | null;
}

/** Una fila por pertenencia del término, con estado, primer término y condición de prueba; opcionalmente solo algunas personas. */
export async function listTermRoster(
  termId: string,
  personIds?: string[],
  exec: Executor = getDb(),
): Promise<TermRosterRow[]> {
  if (personIds?.length === 0) {
    return [];
  }
  const personTerm = alias(membershipTerm, "person_term");
  const committeeTerm = alias(membershipTerm, "committee_term");
  const rows = await exec
    .select({
      personId: committeeMembership.personId,
      status: membership.status,
      firstTermId: membership.firstTermId,
      probation: personTerm.probation,
      reportAsVeteran: personTerm.reportAsVeteran,
      resumedNew: personTerm.resumedNew,
      committeeReportAsVeteran: committeeTerm.reportAsVeteran,
      resumedTransfer: committeeTerm.resumedTransfer,
      committeeProbation: committeeTerm.probation,
      committeeId: committeeMembership.committeeId,
      roleCode: committeeMembership.roleCode,
      transferredIn: committeeMembership.transferredIn,
      joinedAt: committeeMembership.joinedAt,
      leftAt: committeeMembership.leftAt,
    })
    .from(committeeMembership)
    .innerJoin(membership, eq(membership.personId, committeeMembership.personId))
    .leftJoin(
      personTerm,
      and(
        eq(personTerm.personId, committeeMembership.personId),
        eq(personTerm.termId, committeeMembership.termId),
        isNull(personTerm.committeeId),
      ),
    )
    .leftJoin(
      committeeTerm,
      and(
        eq(committeeTerm.personId, committeeMembership.personId),
        eq(committeeTerm.termId, committeeMembership.termId),
        eq(committeeTerm.committeeId, committeeMembership.committeeId),
      ),
    )
    .where(
      and(
        eq(committeeMembership.termId, termId),
        personIds ? inArray(committeeMembership.personId, personIds) : undefined,
      ),
    );
  return rows.map((row) => {
    const reportAsVeteran = row.reportAsVeteran ?? false;
    const resumedNew = row.resumedNew ?? false;
    return {
      ...row,
      probation: row.probation ?? false,
      reportAsVeteran,
      resumedNew,
      isNew: isNewMemberInTerm(
        { firstTermId: row.firstTermId, resumedNew, reportAsVeteran },
        termId,
      ),
      committeeReportAsVeteran: row.committeeReportAsVeteran ?? false,
      committeeProbation: row.committeeProbation ?? false,
      transferredIn: row.transferredIn || (row.resumedTransfer ?? false),
    };
  });
}

interface TermAppointment {
  personId: string;
  kind: (typeof appointment.$inferSelect)["kind"];
  committeeId: string | null;
  title: string | null;
}

/** Cargos de junta y de GH del término: lideran los comités de trabajo y evalúan grupos. */
export async function listAppointmentsForTerm(termId: string): Promise<TermAppointment[]> {
  return getDb()
    .select({
      personId: appointment.personId,
      kind: appointment.kind,
      committeeId: appointment.committeeId,
      title: appointment.title,
    })
    .from(appointment)
    .where(eq(appointment.termId, termId));
}
