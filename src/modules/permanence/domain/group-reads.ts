import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { containsText } from "@/db/filters";
import { type Page, type PageRequest, readPage } from "@/db/rows";
import { listTermRoster } from "@/modules/people";
import { permanenceRule, workGroup, workGroupEvaluator, workGroupMembership } from "../schema";
import { loadCommitteeNames, loadPersonNames } from "./names";
import { groupParamsSchema, WORK_GROUP_KINDS } from "./params";
import type { Evaluation } from "./permanence-types";

// Grupos de trabajo (ADR-036): comandos, siembra de los comités de trabajo, lecturas del admin y
// los roles derivados de los datos.

export interface GroupRef {
  id: string;
  name: string;
  kind: (typeof workGroup.$inferSelect)["kind"];
  code: string | null;
}

const REF_COLUMNS = {
  id: workGroup.id,
  name: workGroup.name,
  kind: workGroup.kind,
  code: workGroup.code,
};

/** Quienes siguen en esos grupos. */
export function liveMembersOf(groupIds: string[]) {
  return and(inArray(workGroupMembership.groupId, groupIds), isNull(workGroupMembership.leftAt));
}

interface MyGroupRoles {
  /** Grupos que la persona lidera en el término. */
  leads: GroupRef[];
  /** Grupos que la persona evalúa en el término. */
  evaluates: GroupRef[];
}

/** Roles derivados de los datos (no permisos técnicos): líder o evaluador de grupos del término. */
export async function listMyGroupRoles(personId: string, termId: string): Promise<MyGroupRoles> {
  const db = getDb();
  const leads = await db
    .select(REF_COLUMNS)
    .from(workGroup)
    .where(and(eq(workGroup.termId, termId), eq(workGroup.leaderPersonId, personId)))
    .orderBy(asc(workGroup.name));
  const evaluatorRows = await db
    .select({ groupId: workGroupEvaluator.groupId })
    .from(workGroupEvaluator)
    .where(eq(workGroupEvaluator.personId, personId));
  const evaluates =
    evaluatorRows.length === 0
      ? []
      : await db
          .select(REF_COLUMNS)
          .from(workGroup)
          .where(
            and(
              eq(workGroup.termId, termId),
              inArray(
                workGroup.id,
                evaluatorRows.map((row) => row.groupId),
              ),
            ),
          )
          .orderBy(asc(workGroup.name));
  return { leads, evaluates };
}

export type WorkGroupRow = typeof workGroup.$inferSelect;

export interface GroupListRow extends WorkGroupRow {
  leaderName: string;
  members: number;
  evaluators: number;
  pending: number;
}

interface GroupMemberView {
  personId: string;
  name: string;
  joinedAt: Date;
  leftAt: Date | null;
  areas: string[];
  evaluation: Evaluation;
  evaluatedById: string | null;
  evaluatedByName: string;
  evaluatedAt: Date | null;
  note: string | null;
  /** Comités vivos de la persona en el término del grupo (T-749). */
  committees: string[];
}

interface GroupDetail {
  group: WorkGroupRow;
  leaderName: string;
  evaluators: Array<{ personId: string; name: string }>;
  members: GroupMemberView[];
}

// ── Lecturas para el admin ────────────────────────────────────────────────────────────────────

interface GroupListParams extends PageRequest {
  q: string;
  termId: string | undefined;
  kind: string | undefined;
}

export async function listGroups(params: GroupListParams): Promise<Page<GroupListRow>> {
  const db = getDb();
  const kind = WORK_GROUP_KINDS.find((item) => item === params.kind);
  const where = and(
    params.termId ? eq(workGroup.termId, params.termId) : undefined,
    kind ? eq(workGroup.kind, kind) : undefined,
    containsText(params.q, workGroup.name),
  );
  const { rows, total } = await readPage(
    params,
    db.select().from(workGroup).where(where).orderBy(asc(workGroup.kind), asc(workGroup.name)),
    db.$count(workGroup, where),
  );
  if (rows.length === 0) {
    return { rows: [], total };
  }
  const ids = rows.map((row) => row.id);
  const members = await db
    .select({
      groupId: workGroupMembership.groupId,
      total: count(),
      pending: sql<number>`count(*) filter (where ${workGroupMembership.evaluation} = 'PENDING')`,
    })
    .from(workGroupMembership)
    .where(liveMembersOf(ids))
    .groupBy(workGroupMembership.groupId);
  const evaluators = await db
    .select({ groupId: workGroupEvaluator.groupId, total: count() })
    .from(workGroupEvaluator)
    .where(inArray(workGroupEvaluator.groupId, ids))
    .groupBy(workGroupEvaluator.groupId);
  const nameOf = await loadPersonNames(rows.map((row) => row.leaderPersonId));
  const memberCounts = new Map(members.map((row) => [row.groupId, row]));
  const evaluatorCounts = new Map(evaluators.map((row) => [row.groupId, row.total]));
  return {
    rows: rows.map((row) => ({
      ...row,
      leaderName: nameOf(row.leaderPersonId),
      members: memberCounts.get(row.id)?.total ?? 0,
      pending: Number(memberCounts.get(row.id)?.pending ?? 0),
      evaluators: evaluatorCounts.get(row.id) ?? 0,
    })),
    total,
  };
}

export async function getGroup(id: string): Promise<WorkGroupRow | null> {
  const [row] = await getDb().select().from(workGroup).where(eq(workGroup.id, id)).limit(1);
  return row ?? null;
}

/** Identifica la actividad de decoración para el onboarding por su código en el término. */
export async function isOfficeDecorationGroup(termId: string, groupId: string): Promise<boolean> {
  const [group] = await getDb()
    .select({ code: workGroup.code, params: permanenceRule.params })
    .from(workGroup)
    .leftJoin(
      permanenceRule,
      and(
        eq(permanenceRule.termId, workGroup.termId),
        eq(permanenceRule.scope, "GENERAL"),
        eq(permanenceRule.key, "decoracion-de-oficina"),
        eq(permanenceRule.computation, "GROUP_EVALUATED"),
      ),
    )
    .where(
      and(
        eq(workGroup.id, groupId),
        eq(workGroup.termId, termId),
        eq(workGroup.kind, "NEW_MEMBER_TASK"),
      ),
    );
  if (!group?.code) return false;

  const rule = groupParamsSchema.safeParse(group.params);
  const configuredCode =
    rule.success && rule.data.groupKind === "NEW_MEMBER_TASK" ? rule.data.code : undefined;
  // ADR-062: la evidencia importada ya identifica la decoración con este código.
  return group.code === (configuredCode ?? "DECORACION");
}

export async function getGroupDetail(id: string): Promise<GroupDetail | null> {
  const group = await getGroup(id);
  if (!group) {
    return null;
  }
  const db = getDb();
  const evaluatorRows = await db
    .select({ personId: workGroupEvaluator.personId })
    .from(workGroupEvaluator)
    .where(eq(workGroupEvaluator.groupId, id));
  const memberRows = await db
    .select()
    .from(workGroupMembership)
    .where(eq(workGroupMembership.groupId, id))
    .orderBy(asc(workGroupMembership.joinedAt));
  const nameOf = await loadPersonNames([
    ...evaluatorRows.map((row) => row.personId),
    ...memberRows.flatMap((row) => [row.personId, row.evaluatedById]),
    group.leaderPersonId,
  ]);
  const memberIds = memberRows.map((row) => row.personId);
  const roster = memberIds.length > 0 ? await listTermRoster(group.termId, memberIds) : [];
  const committeeName = await loadCommitteeNames(roster.map((row) => row.committeeId));
  const committeesOf = (personId: string) =>
    roster
      .filter((row) => row.personId === personId && row.leftAt === null)
      .map((row) => committeeName(row.committeeId))
      .filter((value) => value !== "")
      .sort((a, b) => a.localeCompare(b, "es"));
  return {
    group,
    leaderName: nameOf(group.leaderPersonId),
    evaluators: evaluatorRows.map((row) => ({
      personId: row.personId,
      name: nameOf(row.personId),
    })),
    members: memberRows.map((row) => ({
      personId: row.personId,
      name: nameOf(row.personId),
      joinedAt: row.joinedAt,
      leftAt: row.leftAt,
      areas: row.areas,
      evaluation: row.evaluation,
      evaluatedById: row.evaluatedById,
      evaluatedByName: nameOf(row.evaluatedById),
      evaluatedAt: row.evaluatedAt,
      note: row.note,
      committees: committeesOf(row.personId),
    })),
  };
}

// Lecturas para las convocatorias internas: crm no importa permanence, así que la capa de la app
// compone con estas referencias.

export async function listGroupRefs(ids: string[]): Promise<Map<string, GroupRef>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await getDb().select(REF_COLUMNS).from(workGroup).where(inArray(workGroup.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

/** Grupos de un término (o de todos) como opciones "código o nombre" para el kit de convocatorias. */
export async function listGroupOptions(
  termId?: string,
): Promise<Array<GroupRef & { termId: string }>> {
  return getDb()
    .select({ ...REF_COLUMNS, termId: workGroup.termId })
    .from(workGroup)
    .where(termId ? eq(workGroup.termId, termId) : undefined)
    .orderBy(asc(workGroup.name));
}

/** Ids de los grupos en los que la persona está viva (para no ofrecerle su propia convocatoria). */
export async function listGroupIdsOf(personId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ groupId: workGroupMembership.groupId })
    .from(workGroupMembership)
    .where(and(eq(workGroupMembership.personId, personId), isNull(workGroupMembership.leftAt)));
  return rows.map((row) => row.groupId);
}
