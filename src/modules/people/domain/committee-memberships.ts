import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { writtenRow } from "@/db/rows";
import type { CommandContext, Executor, Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { committeeMembershipChanged } from "@/domain-events/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm, getTerm, listAllTerms, type TermRow } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { groupBy } from "@/shared/lib/group-by";
import { committee, committeeMembership, committeeRole, membership } from "../schema";
import type { MembershipStatus } from "./access-pure";
import { MEMBER_ROLE, type RoleView, rolesKey } from "./committee-direction-pure";
import { closeCommitteeMembership } from "./committee-membership-closing";
import {
  type CommitteeMembershipRef,
  type LiveRole,
  listLiveRolesByMembership,
  type RoleAssignmentInput,
  replaceRoles,
  roleAssignmentInputSchema,
  rolesFromInput,
} from "./committee-role-assignments";
import { liveCommitteeMembershipIn } from "./committees";
import { assertNoInhabilities, leadershipRolesOf, type Override } from "./inhabilities";
import type { HeldRole } from "./inhabilities-pure";
import { lockMembershipCycle } from "./wallet-member";

// Pertenencia a comité por término (ADR-005): de 1 a 3 para activos. Los cargos viven en
// `committee_role_assignment` (ADR-058), con un titular y una codirección por cargo, comité y término;
// `roleCode` conserva el cargo principal derivado.

export const committeeMembershipInputSchema = z.object({
  committeeId: z.string().trim().min(1),
  /** Cargo suelto (ADR-029), para quien todavía manda uno solo; si viene `roles`, manda `roles`. */
  roleCode: z.string().trim().min(1).max(40).default(MEMBER_ROLE),
  roles: z.array(roleAssignmentInputSchema).default([]),
  transferredIn: z.boolean().default(false),
});

/** Lo que aceptan los comandos: todo menos el comité puede faltar. */
export type CommitteeMembershipInput = z.input<typeof committeeMembershipInputSchema>;

interface CommitteeMembershipView {
  id: string;
  committeeId: string;
  committeeName: string;
  committeeSlug: string;
  /** Cargo principal derivado; `roles` trae todos los vivos, con codirección. */
  roleCode: string;
  roleLabel: string;
  isLeadership: boolean;
  roles: RoleView[];
  transferredIn: boolean;
  joinedAt: Date | null;
  leftAt: Date | null;
}

/** Los cargos vivos de una pertenencia como vista: solo lo que la interfaz muestra. */
export function rolesOf(roles: Map<string, LiveRole[]>, membershipId: string): RoleView[] {
  return (roles.get(membershipId) ?? []).map(({ roleCode, roleLabel, coDirector }) => ({
    roleCode,
    roleLabel,
    coDirector,
  }));
}

/** Los comités vivos de estas personas en el término, por nombre, con sus cargos. */
export async function listLiveCommitteesOf(personIds: string[], termId: string) {
  if (personIds.length === 0) {
    return [];
  }
  const rows = await getDb()
    .select({
      membershipId: committeeMembership.id,
      personId: committeeMembership.personId,
      committeeId: committee.id,
      slug: committee.slug,
      name: committee.name,
      logoKey: committee.logoKey,
      roleCode: committeeMembership.roleCode,
      roleLabel: committeeRole.label,
      isLeadership: committeeRole.isLeadership,
    })
    .from(committeeMembership)
    .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
    .innerJoin(committeeRole, eq(committeeRole.code, committeeMembership.roleCode))
    .where(and(inArray(committeeMembership.personId, personIds), liveCommitteeMembershipIn(termId)))
    .orderBy(asc(committee.name));
  const roles = await listLiveRolesByMembership(
    getDb(),
    rows.map((row) => row.membershipId),
  );
  return rows.map(({ membershipId, ...row }) => ({ ...row, roles: rolesOf(roles, membershipId) }));
}

export interface TermCommittees {
  termId: string;
  termCode: string;
  items: CommitteeMembershipView[];
}

const viewColumns = {
  id: committeeMembership.id,
  committeeId: committeeMembership.committeeId,
  committeeName: committee.name,
  committeeSlug: committee.slug,
  roleCode: committeeMembership.roleCode,
  roleLabel: committeeRole.label,
  isLeadership: committeeRole.isLeadership,
  transferredIn: committeeMembership.transferredIn,
  joinedAt: committeeMembership.joinedAt,
  leftAt: committeeMembership.leftAt,
};

/** «Cargo del comité», o que fue del comité si no tuvo cargo. */
export function committeeMembershipTitle({
  roles,
  committeeName: comité,
}: Pick<CommitteeMembershipView, "roles" | "committeeName">): string {
  return roles.length > 0
    ? t("T-4950", { cargo: roles.map((role) => role.roleLabel).join(" y "), comité })
    : t("T-4949", { comité });
}

/** Comités por término, del más reciente al más viejo, con el cargo en cada uno. */
export async function listCommitteeMembershipsByTerm(personId: string): Promise<TermCommittees[]> {
  const [rows, terms] = await Promise.all([
    getDb()
      .select({ ...viewColumns, termId: committeeMembership.termId })
      .from(committeeMembership)
      .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
      .innerJoin(committeeRole, eq(committeeRole.code, committeeMembership.roleCode))
      .where(eq(committeeMembership.personId, personId))
      .orderBy(asc(committee.name)),
    listAllTerms(),
  ]);
  const roles = await listLiveRolesByMembership(
    getDb(),
    rows.map((row) => row.id),
  );
  const termById = new Map(terms.map((term) => [term.id, term]));
  const startsOn = (termId: string) => termById.get(termId)?.startsOn ?? "";
  const grouped = groupBy(
    rows,
    (row) => row.termId,
    ({ termId: _termId, ...view }) => ({ ...view, roles: rolesOf(roles, view.id) }),
  );
  return [...grouped]
    .map(([termId, items]) => ({ termId, termCode: termById.get(termId)?.code ?? "", items }))
    .sort((a, b) => startsOn(b.termId).localeCompare(startsOn(a.termId)));
}

export interface CurrentCommittees {
  term: TermRow | null;
  committees: (CommitteeMembershipView & { logoKey: string | null })[];
  /** Entró en el término actual: el inicio le muestra el onboarding. */
  isNew: boolean;
}

/** Los comités vivos de la persona en el término actual (inicio de Mi OE, directorio, carnet). */
export async function getCurrentCommittees(
  personId: string,
  exec: Executor = getDb(),
  now = new Date(),
): Promise<CurrentCommittees> {
  const current = await getCurrentTerm(now, exec);
  if (!current) {
    return { term: null, committees: [], isNew: false };
  }
  const [own] = await exec
    .select({ firstTermId: membership.firstTermId })
    .from(membership)
    .where(eq(membership.personId, personId));
  const rows = await exec
    .select({ ...viewColumns, logoKey: committee.logoKey })
    .from(committeeMembership)
    .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
    .innerJoin(committeeRole, eq(committeeRole.code, committeeMembership.roleCode))
    .where(and(eq(committeeMembership.personId, personId), liveCommitteeMembershipIn(current.id)))
    .orderBy(asc(committee.name));
  const roles = await listLiveRolesByMembership(
    exec,
    rows.map((row) => row.id),
  );
  return {
    term: current,
    committees: rows.map((row) => ({ ...row, roles: rolesOf(roles, row.id) })),
    isNew: own?.firstTermId === current.id,
  };
}

/**
 * Toma lo que cambia los comités o los cargos de la persona (ADR-118): el consultivo del ciclo de
 * membresía y después su fila de membresía. En ese orden: escribir pertenencias referencia la fila
 * de `person`, y sin el consultivo se cruza con una anonimización (ADR-123). Quien llama no trae
 * tomada ninguna fila de esa persona.
 */
export async function lockCommitteeChanges(tx: Tx, personId: string): Promise<void> {
  await lockMembershipCycle(tx, personId);
  await tx
    .select({ personId: membership.personId })
    .from(membership)
    .where(eq(membership.personId, personId))
    .for("update");
}

/**
 * Los mismos comités vivos, para quien va a armar un cambio sobre ellos dentro de su comando: lo que
 * devuelve no cambia hasta que la transacción confirme (ADR-121 regla 15).
 */
export async function getCurrentCommitteesForUpdate(
  tx: Tx,
  personId: string,
  now = new Date(),
): Promise<CurrentCommittees> {
  await lockCommitteeChanges(tx, personId);
  return getCurrentCommittees(personId, tx, now);
}

interface LiveCommitteePayload {
  committeeId: string;
  /** Cargo principal derivado: el de menor orden entre los vivos, o MIEMBRO. */
  roleCode: string;
  transferredIn: boolean;
  roles: RoleAssignmentInput[];
}

/** Las pertenencias vivas en el término, como viajan en la auditoría y en `committee-membership.changed`. */
async function liveCommitteesPayload(
  exec: Executor,
  personId: string,
  termId: string,
): Promise<LiveCommitteePayload[]> {
  const rows = await exec
    .select({
      id: committeeMembership.id,
      committeeId: committeeMembership.committeeId,
      roleCode: committeeMembership.roleCode,
      transferredIn: committeeMembership.transferredIn,
    })
    .from(committeeMembership)
    .where(and(eq(committeeMembership.personId, personId), liveCommitteeMembershipIn(termId)));
  const roles = await listLiveRolesByMembership(
    exec,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    committeeId: row.committeeId,
    roleCode: row.roleCode,
    transferredIn: row.transferredIn,
    roles: (roles.get(row.id) ?? []).map(({ roleCode, coDirector }) => ({ roleCode, coDirector })),
  }));
}

/** Avisa que cambiaron los comités o los cargos de la persona en el término, con los que quedan vivos. */
export async function emitCommitteesChanged(
  ctx: CommandContext,
  personId: string,
  termId: string,
  live?: LiveCommitteePayload[],
): Promise<void> {
  const committees = live ?? (await liveCommitteesPayload(ctx.tx, personId, termId));
  await ctx.emit(
    eventOf(committeeMembershipChanged, {
      actorId: ctx.actor.personId,
      personId,
      termId,
      committees,
    }),
  );
}

/** La pertenencia de la persona a ese comité en el término, viva o cerrada. */
export async function findCommitteeMembership(
  exec: Executor,
  ref: { personId: string; committeeId: string; termId: string },
): Promise<typeof committeeMembership.$inferSelect | null> {
  const [row] = await exec
    .select()
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.personId, ref.personId),
        eq(committeeMembership.committeeId, ref.committeeId),
        eq(committeeMembership.termId, ref.termId),
      ),
    );
  return row ?? null;
}

/** La pertenencia viva de la persona al comité, o T-2173. */
export async function requireLiveCommitteeMembership(
  exec: Executor,
  personId: string,
  scope: { committeeId: string; termId: string },
): Promise<CommitteeMembershipRef> {
  const row = await findCommitteeMembership(exec, { personId, ...scope });
  if (!row || row.leftAt !== null) {
    throw new DomainError(t("T-2173"), "personId");
  }
  return row;
}

/** Deja los cargos de una pertenencia como dice la lista; si cambian, lo audita y lo avisa. */
export async function changeRoles(
  ctx: CommandContext,
  member: CommitteeMembershipRef,
  roles: RoleAssignmentInput[],
  now: Date,
): Promise<{ changed: boolean }> {
  const { personId, committeeId, termId } = member;
  const { changed, before, after } = await replaceRoles(ctx.tx, member, roles, now);
  if (changed) {
    await ctx.audit({
      action: "committee-roles.set",
      entityType: "person",
      entityId: personId,
      before: { committeeId, termId, roles: before },
      after: { committeeId, termId, roles: after },
    });
    await emitCommitteesChanged(ctx, personId, termId);
  }
  return { changed };
}

export async function createCommitteeMembership(
  exec: Executor,
  values: Omit<CommitteeMembershipRef, "id"> & { transferredIn: boolean; joinedAt: Date },
): Promise<CommitteeMembershipRef> {
  const created = await writtenRow(
    exec.insert(committeeMembership).values(values).returning({ id: committeeMembership.id }),
  );
  return { ...values, id: created.id };
}

// Estados de membresía con los que se cambia de comités. Hoy coincide con `SIGN_IN_STATUSES`, pero
// es otra regla: quién entra y quién cambia de comités pueden separarse.
const COMMITTEE_CHANGE_STATUSES: readonly MembershipStatus[] = ["ACTIVE", "ON_LEAVE", "HONORARY"];

/**
 * Deja las pertenencias de la persona en un término como dice la lista: cierra las que ya no figuran
 * (con sus cargos), actualiza las que siguen y crea las nuevas. No toma el candado del ciclo de
 * membresía: la admisión llega con la fila de `person`, y pedirlo acá invertiría el orden.
 */
export async function setCommitteeMemberships(
  ctx: CommandContext,
  personId: string,
  termId: string,
  rows: CommitteeMembershipInput[],
  now = new Date(),
  override?: Override,
): Promise<void> {
  await writeCommitteeMemberships(ctx, personId, termId, rows, now, override, "ALWAYS");
}

/**
 * Lo mismo para quien repite una lista que puede no traer cambios, como el roster: valida igual y,
 * si las pertenencias vivas ya son las de la lista, no escribe, no audita ni emite (ADR-120).
 */
export async function setCommitteeMembershipsIfChanged(
  ctx: CommandContext,
  personId: string,
  termId: string,
  rows: CommitteeMembershipInput[],
  now = new Date(),
  override?: Override,
): Promise<void> {
  await writeCommitteeMemberships(ctx, personId, termId, rows, now, override, "IF_CHANGED");
}

type WantedCommittees = Map<string, { transferredIn: boolean; roles: RoleAssignmentInput[] }>;

function wantedCommittees(rows: CommitteeMembershipInput[]): WantedCommittees {
  return new Map(
    rows.map((row) => [
      row.committeeId,
      {
        transferredIn: row.transferredIn ?? false,
        roles: rolesFromInput(row.roleCode, row.roles),
      },
    ]),
  );
}

/** Si las pertenencias vivas son exactamente las pedidas: comités, transferencia y cargos. */
function alreadyHolds(live: LiveCommitteePayload[], wanted: WantedCommittees): boolean {
  return (
    live.length === wanted.size &&
    live.every((row) => {
      const target = wanted.get(row.committeeId);
      return (
        target !== undefined &&
        target.transferredIn === row.transferredIn &&
        rolesKey(target.roles) === rolesKey(row.roles)
      );
    })
  );
}

/** Los activos necesitan entre `committees.min` y `committees.max` comités. */
async function assertCommitteeCount(size: number): Promise<void> {
  const [min, max] = await Promise.all([
    requireConfig("committees.min"),
    requireConfig("committees.max"),
  ]);
  if (size < min || size > max) {
    throw new DomainError(t("T-451", { min, max }), "committeeId");
  }
}

/** Un comité desactivado no recibe pertenencias nuevas ni reabre una cerrada (ADR-073). */
async function assertNoneInactive(tx: Tx, committeeIds: string[]): Promise<void> {
  if (committeeIds.length === 0) {
    return;
  }
  const [inactive] = await tx
    .select({ name: committee.name })
    .from(committee)
    .where(and(inArray(committee.id, committeeIds), eq(committee.status, "INACTIVE")))
    .orderBy(asc(committee.name))
    .limit(1);
  if (inactive) {
    throw new DomainError(t("T-2618", { comité: inactive.name }), "committeeId");
  }
}

/** Cierra, actualiza y crea las pertenencias hasta dejar las de la lista. */
async function applyCommittees(
  ctx: CommandContext,
  ref: { personId: string; termId: string },
  existing: (typeof committeeMembership.$inferSelect)[],
  wanted: WantedCommittees,
  now: Date,
): Promise<void> {
  // Primero se cierran las que sobran, con sus cargos: así un cargo que pasa a otra pertenencia no
  // choca con el anterior dentro de la misma transacción.
  for (const row of existing) {
    if (!wanted.has(row.committeeId) && row.leftAt === null) {
      await closeCommitteeMembership(ctx, row, now);
    }
  }
  for (const row of existing) {
    const target = wanted.get(row.committeeId);
    if (!target) {
      continue;
    }
    await ctx.tx
      .update(committeeMembership)
      .set({ transferredIn: target.transferredIn, leftAt: null })
      .where(eq(committeeMembership.id, row.id));
    await replaceRoles(ctx.tx, row, target.roles, now);
  }
  for (const [committeeId, target] of wanted) {
    if (existing.some((row) => row.committeeId === committeeId)) {
      continue;
    }
    const created = await createCommitteeMembership(ctx.tx, {
      ...ref,
      committeeId,
      transferredIn: target.transferredIn,
      joinedAt: now,
    });
    await replaceRoles(ctx.tx, created, target.roles, now);
  }
}

async function writeCommitteeMemberships(
  ctx: CommandContext,
  personId: string,
  termId: string,
  rows: CommitteeMembershipInput[],
  now: Date,
  override: Override | undefined,
  mode: "ALWAYS" | "IF_CHANGED",
): Promise<void> {
  const wanted = wantedCommittees(rows);
  // La fila se lee con el candado que la baja toma antes de cerrar pertenencias: quien llega segundo
  // ve lo que el otro confirmó, y nadie de baja queda con una pertenencia viva.
  const [current] = await ctx.tx
    .select({ status: membership.status })
    .from(membership)
    .where(eq(membership.personId, personId))
    .for("update");
  if (!current || !COMMITTEE_CHANGE_STATUSES.includes(current.status)) {
    throw new DomainError(t("T-3246"), "committeeId");
  }
  if (!(await getTerm(termId, ctx.tx))) {
    throw new DomainError(t("T-032"), "termId");
  }
  if (current.status === "ACTIVE") {
    await assertCommitteeCount(wanted.size);
  }
  // Inhabilidades y topes (ADR-060): la lista es el conjunto final de cargos de comité.
  const wantedRoles: HeldRole[] = [];
  for (const [committeeId, target] of wanted) {
    wantedRoles.push(...(await leadershipRolesOf(ctx.tx, committeeId, target.roles)));
  }
  await assertNoInhabilities(ctx, {
    personId,
    termId,
    replacing: [],
    replacingAllCommittees: true,
    wanted: wantedRoles,
    override,
    now,
  });
  const existing = await ctx.tx
    .select()
    .from(committeeMembership)
    .where(and(eq(committeeMembership.personId, personId), eq(committeeMembership.termId, termId)));
  const live = new Set(existing.filter((row) => row.leftAt === null).map((row) => row.committeeId));
  await assertNoneInactive(
    ctx.tx,
    [...wanted.keys()].filter((committeeId) => !live.has(committeeId)),
  );
  const before = await liveCommitteesPayload(ctx.tx, personId, termId);
  if (mode === "IF_CHANGED" && alreadyHolds(before, wanted)) {
    return;
  }
  await applyCommittees(ctx, { personId, termId }, existing, wanted, now);
  const after = await liveCommitteesPayload(ctx.tx, personId, termId);
  await ctx.audit({
    action: "committee-membership.set",
    entityType: "person",
    entityId: personId,
    before: { termId, committees: before },
    after: { termId, committees: after, effectiveAt: now.toISOString() },
  });
  await emitCommitteesChanged(ctx, personId, termId, after);
}

export interface CommitteeRoleRow {
  id: string;
  code: string;
  label: string;
  isLeadership: boolean;
  /** No puede faltar en ningún comité: General y Financiero. */
  required: boolean;
  /** Capacidades que el cargo habilita sobre su comité (domain/capabilities.ts). */
  capabilities: string[];
  sortOrder: number;
  /** Retirado del catálogo de comités y su reemplazo. */
  retired: boolean;
  replacedByCode: string | null;
}

export async function listCommitteeRoles(): Promise<CommitteeRoleRow[]> {
  const rows = await getDb()
    .select()
    .from(committeeRole)
    .orderBy(asc(committeeRole.sortOrder), asc(committeeRole.label));
  return rows.map((row) => ({ ...row, id: row.code }));
}
