import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { membership, person } from "../schema";
import {
  type MembershipStatus,
  SIGN_IN_STATUSES,
  type SignInAccess,
  signInAccess,
} from "./access-pure";

interface MemberSummary {
  personId: string;
  email: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  membershipStatus: MembershipStatus;
  /** Las sesiones creadas antes de esta marca no valen (ADR-034). */
  sessionsRevokedAt: Date | null;
  /** Con qué entra: miembro, egresado o `null` si no entra. */
  access: SignInAccess | null;
}

const summaryColumns = {
  personId: person.id,
  email: person.email,
  firstName: person.firstName,
  lastName: person.lastName,
  preferredName: person.preferredName,
  membershipStatus: membership.status,
  sessionsRevokedAt: person.sessionsRevokedAt,
  endReason: membership.endReason,
  anonymizedAt: person.anonymizedAt,
};

type SummaryRow = Omit<MemberSummary, "access"> & {
  endReason: string | null;
  anonymizedAt: Date | null;
};

function withAccess({ endReason, anonymizedAt, ...row }: SummaryRow): MemberSummary {
  return {
    ...row,
    access: signInAccess({ status: row.membershipStatus, endReason, anonymizedAt }),
  };
}

/** Persona del roster que puede entrar, por su correo institucional en minúsculas. */
export async function findEligibleMemberByEmail(
  email: string,
  exec: Executor = getDb(),
): Promise<MemberSummary | null> {
  const [row] = await exec
    .select(summaryColumns)
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(
      and(
        eq(person.email, email),
        or(
          inArray(membership.status, SIGN_IN_STATUSES),
          and(
            eq(membership.status, "INACTIVE"),
            eq(membership.endReason, "GRADUATION"),
            isNull(person.anonymizedAt),
          ),
        ),
      ),
    )
    .limit(1);
  return row ? withAccess(row) : null;
}

export async function getMemberSummary(personId: string): Promise<MemberSummary | null> {
  const [row] = await getDb()
    .select(summaryColumns)
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(eq(person.id, personId))
    .limit(1);
  return row ? withAccess(row) : null;
}

/**
 * Quiénes pueden entrar hoy: la lista de quien necesita contraseña (ADR-051). No sale del roster del
 * término: un honorario o alguien en licencia puede no tener comité este semestre y entra igual.
 */
export async function listSignInMemberIds(): Promise<string[]> {
  const rows = await getDb()
    .select({ personId: person.id })
    .from(membership)
    .innerJoin(person, eq(person.id, membership.personId))
    .where(and(inArray(membership.status, SIGN_IN_STATUSES), isNull(person.anonymizedAt)));
  return rows.map((row) => row.personId);
}
