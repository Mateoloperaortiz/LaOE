import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { type BoardSeat, isOperative, listAppointmentsForTerm } from "@/modules/people";
import { workGroup, workGroupMembership } from "../schema";
import { createGroup } from "./groups";

// Los comités de trabajo: el catálogo, su siembra en el término, quién pertenece a cada uno y quién
// lo lidera.

/**
 * Los siete comités de trabajo por código (12-permanencia), con el líder que da su cargo de junta.
 * El CCM lo dirige la Vicepresidencia de Comunicaciones y Mercadeo (Est. art. 27.8; ADR-194).
 */
export const WORK_COMMITTEES = [
  { code: "CAP", name: "Comité de Acompañamiento Presidencial", leaderKind: "PRESIDENT" },
  { code: "CGH", name: "Comité de Gestión Humana", leaderKind: "VP_GH" },
  { code: "CCM", name: "Comité de Creatividad y Mercadeo", leaderKind: "VP_COMMUNICATIONS" },
  { code: "CAE", name: "Comité de Alianzas Estratégicas", leaderKind: "VP_PUBLIC_RELATIONS" },
  { code: "CML", name: "Comité de Mejoramiento Logístico", leaderKind: "VP_ADMIN" },
  { code: "CAF", name: "Comité de Acompañamiento Financiero", leaderKind: "VP_FINANCE" },
  { code: "ATHLETIC", name: "Equipo deportivo Athletic OE", leaderKind: null },
] as const satisfies ReadonlyArray<{ code: string; name: string; leaderKind: BoardSeat | null }>;

export type WorkCommitteeCode = (typeof WORK_COMMITTEES)[number]["code"];

/** Siembra los comités de trabajo que falten en el término; devuelve cuántos creó. */
async function seedWorkCommittees(
  ctx: CommandContext,
  termId: string,
  appointments: ReadonlyArray<{ personId: string; kind: string }>,
): Promise<number> {
  const existing = await ctx.tx
    .select({ code: workGroup.code })
    .from(workGroup)
    .where(and(eq(workGroup.termId, termId), eq(workGroup.kind, "WORK_COMMITTEE")));
  const missing = WORK_COMMITTEES.filter(({ code }) => !existing.some((row) => row.code === code));
  for (const { code, name, leaderKind } of missing) {
    await createGroup(ctx, {
      termId,
      kind: "WORK_COMMITTEE",
      name,
      code,
      leaderPersonId: appointments.find((item) => item.kind === leaderKind)?.personId,
    });
  }
  return missing.length;
}

export async function seedWorkCommitteesAs(actor: Actor, termId: string): Promise<number> {
  const appointments = await listAppointmentsForTerm(termId);
  return runCommand(actor, (ctx) => seedWorkCommittees(ctx, termId, appointments));
}

/** Términos en los que la persona perteneció a un comité de trabajo (Regl. art. 23.5; ADR-060). */
export async function listWorkCommitteeTermIds(personId: string): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ termId: workGroup.termId })
    .from(workGroupMembership)
    .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
    .where(and(eq(workGroupMembership.personId, personId), eq(workGroup.kind, "WORK_COMMITTEE")));
  return rows.map((row) => row.termId);
}

/** El comité de trabajo de ese código en el término. */
export function workCommitteeWhere(termId: string, code: WorkCommitteeCode) {
  return and(
    eq(workGroup.termId, termId),
    eq(workGroup.kind, "WORK_COMMITTEE"),
    eq(workGroup.code, code),
  );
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
        workCommitteeWhere(termId, code),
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
    .where(and(workCommitteeWhere(termId, code), isNull(workGroupMembership.leftAt)))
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
  code: WorkCommitteeCode,
  exec: Executor = getDb(),
): Promise<boolean> {
  const [row] = await exec
    .select({ id: workGroup.id })
    .from(workGroup)
    .where(and(workCommitteeWhere(termId, code), eq(workGroup.leaderPersonId, personId)))
    .limit(1);
  return row !== undefined;
}
