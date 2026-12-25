import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { canParticipate, getMembershipRef } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { workGroup, workGroupMembership } from "../schema";

// Quién pertenece a un comité de trabajo del término y quién lo lidera.

/** Términos en los que la persona perteneció a un comité de trabajo (Regl. art. 23.5; ADR-060). */
export async function listWorkCommitteeTermIds(personId: string): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ termId: workGroup.termId })
    .from(workGroupMembership)
    .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
    .where(and(eq(workGroupMembership.personId, personId), eq(workGroup.kind, "WORK_COMMITTEE")));
  return rows.map((row) => row.termId);
}

/** Pertenencia operativa al CML del término, sin conceder permisos del resto de permanencia. */
export async function hasCurrentCmlMembership(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
): Promise<boolean> {
  const current = await getCurrentTerm(new Date(), exec);
  if (current?.id !== termId) return false;
  return hasCmlMembershipInTerm(personId, termId, exec);
}

/** La composición ya resolvió el término: conserva la pertenencia viva y el estado operativo. */
export async function hasCmlMembershipInTerm(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
): Promise<boolean> {
  return hasWorkCommitteeMembership(personId, termId, "CML", exec);
}

/** Acompañamiento Financiero vigente en el semestre, con membresía operativa (ADR-220). */
export function isCafMember(personId: string, termId: string, exec: Executor = getDb()) {
  return hasWorkCommitteeMembership(personId, termId, "CAF", exec);
}

/** Si la persona está en el CAP del semestre, con membresía operativa (ADR-197). */
export function isCapMember(personId: string, termId: string, exec: Executor = getDb()) {
  return hasWorkCommitteeMembership(personId, termId, "CAP", exec);
}

type WorkCommitteeCode = "CAP" | "CCM" | "CML" | "CAF";

/** El comité de trabajo de ese código en el término. */
export function isWorkCommittee(termId: string, code: string) {
  return and(
    eq(workGroup.termId, termId),
    eq(workGroup.kind, "WORK_COMMITTEE"),
    eq(workGroup.code, code),
  );
}

/** Con membresía activa u honoraria. */
export async function isOperative(personId: string, exec: Executor = getDb()): Promise<boolean> {
  return canParticipate((await getMembershipRef(personId, exec))?.status);
}

/** Pertenencia viva al comité de trabajo y membresía activa u honoraria. */
export async function hasWorkCommitteeMembership(
  personId: string,
  termId: string,
  code: WorkCommitteeCode,
  exec: Executor = getDb(),
): Promise<boolean> {
  if (!(await isOperative(personId, exec))) return false;
  const [row] = await exec
    .select({ id: workGroupMembership.id })
    .from(workGroupMembership)
    .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
    .where(
      and(
        eq(workGroupMembership.personId, personId),
        isWorkCommittee(termId, code),
        isNull(workGroupMembership.leftAt),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Quiénes cumplen `hasWorkCommitteeMembership` en el término, para los avisos (ADR-203). */
export async function listWorkCommitteeMemberIds(
  termId: string,
  code: WorkCommitteeCode,
  exec: Executor = getDb(),
): Promise<string[]> {
  const rows = await exec
    .selectDistinct({ personId: workGroupMembership.personId })
    .from(workGroupMembership)
    .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
    .where(and(isWorkCommittee(termId, code), isNull(workGroupMembership.leftAt)))
    .orderBy(asc(workGroupMembership.personId));
  const members: string[] = [];
  for (const { personId } of rows) {
    if (await isOperative(personId, exec)) members.push(personId);
  }
  return members;
}

/**
 * Si la persona lidera en el término el comité de trabajo de ese código. Quien lidera el Athletic
 * maneja sus pronósticos (ADR-197).
 */
export async function leadsWorkCommittee(
  personId: string,
  termId: string,
  code: string,
  exec: Executor = getDb(),
): Promise<boolean> {
  const [row] = await exec
    .select({ id: workGroup.id })
    .from(workGroup)
    .where(and(isWorkCommittee(termId, code), eq(workGroup.leaderPersonId, personId)))
    .limit(1);
  return row !== undefined;
}
