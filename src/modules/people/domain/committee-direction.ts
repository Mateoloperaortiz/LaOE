import { and, asc, eq, ilike, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { CommandContext, Executor } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { committeeRemovalRequested } from "@/domain-events/people";
import { requireConfig } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  appointment,
  committee,
  committeeMembership,
  committeeRole,
  committeeRoleAssignment,
  membership,
  person,
} from "../schema";
import {
  COMMITTEE_CAPABILITIES,
  type CommitteeCapability,
  parseCapabilities,
} from "./capabilities";
import {
  checkRolesChange,
  type DirectionActor,
  type RoleState,
  type RoleView,
  rolesChangeMessage,
} from "./committee-direction-pure";
import {
  createCommitteeMembership,
  emitCommitteesChanged,
  liveCommitteesPayload,
  lockCommitteeChanges,
} from "./committee-memberships";
import {
  listLiveRolesByMembership,
  type MembershipRef,
  normalizeRoles,
  type RoleAssignmentInput,
  replaceRoles,
  roleAssignmentInputSchema,
} from "./committee-role-assignments";
import { type CommitteeRef, LIVE_COMMITTEE_STATUSES } from "./committees";
import { assertNoInhabilities, leadershipRolesOf } from "./inhabilities";

// La dirección del comité (ADR-058). Las guardas releen la dirección de los datos aunque la página ya
// la haya comprobado (ADR-011). `people` no conoce `Permission`: ADMIN y el líder técnico llegan desde
// `src/app` con todas las capacidades.

const OPERATING_STATUSES = ["ACTIVE", "HONORARY"] as const;
/** Quien está en licencia conserva las capacidades de su cargo de mesa (Regl. art. 27 par. 9; ADR-060). */
const DIRECTION_STATUSES = ["ACTIVE", "HONORARY", "ON_LEAVE"] as const;

/** Un cargo vivo de dirección. */
const isLiveDirection = and(
  isNull(committeeRoleAssignment.endedAt),
  eq(committeeRole.isLeadership, true),
);

/** El mismo, de quien puede ejercerlo y en un comité que sigue vivo. */
const isExercisedDirection = and(
  isLiveDirection,
  inArray(committee.status, LIVE_COMMITTEE_STATUSES),
  inArray(membership.status, DIRECTION_STATUSES),
);

const refColumns = {
  id: committee.id,
  slug: committee.slug,
  name: committee.name,
  logoKey: committee.logoKey,
  publicationStatus: committee.publicationStatus,
};

type RefRow = Pick<
  typeof committee.$inferSelect,
  "id" | "slug" | "name" | "logoKey" | "publicationStatus"
>;

/** La referencia de una fila cuya consulta ya exigió que el comité esté vivo. */
function liveCommitteeRef(row: RefRow): CommitteeRef {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    logoKey: row.logoKey,
    isPublished: row.publicationStatus === "PUBLISHED",
    live: true,
  };
}

interface DirectedCommittee {
  committee: CommitteeRef;
  roles: RoleView[];
  capabilities: CommitteeCapability[];
  isGeneral: boolean;
}

/**
 * Comités que la persona dirige en el término: cargos vivos de dirección, membresía que puede operar y
 * comité activo. Las capacidades son la unión de las de sus cargos.
 */
export const listMyCommitteeCapabilities = cache(
  async (
    personId: string,
    termId: string,
    exec: Executor = getDb(),
  ): Promise<DirectedCommittee[]> => {
    const rows = await exec
      .select({
        ...refColumns,
        roleCode: committeeRoleAssignment.roleCode,
        roleLabel: committeeRole.label,
        coDirector: committeeRoleAssignment.coDirector,
        capabilities: committeeRole.capabilities,
      })
      .from(committeeRoleAssignment)
      .innerJoin(committeeRole, eq(committeeRole.code, committeeRoleAssignment.roleCode))
      .innerJoin(committee, eq(committee.id, committeeRoleAssignment.committeeId))
      .innerJoin(membership, eq(membership.personId, committeeRoleAssignment.personId))
      .where(
        and(
          eq(committeeRoleAssignment.personId, personId),
          eq(committeeRoleAssignment.termId, termId),
          isExercisedDirection,
        ),
      )
      .orderBy(asc(committee.name), asc(committeeRole.sortOrder), asc(committeeRole.label));
    const byCommittee = new Map<string, DirectedCommittee>();
    for (const row of rows) {
      let entry = byCommittee.get(row.id);
      if (!entry) {
        entry = {
          committee: liveCommitteeRef(row),
          roles: [],
          capabilities: [],
          isGeneral: false,
        };
        byCommittee.set(row.id, entry);
      }
      entry.roles.push({
        roleCode: row.roleCode,
        roleLabel: row.roleLabel,
        coDirector: row.coDirector,
      });
      entry.capabilities = parseCapabilities([...entry.capabilities, ...row.capabilities]);
      entry.isGeneral = entry.isGeneral || row.roleCode === "GENERAL";
    }
    return [...byCommittee.values()];
  },
);

/**
 * Quiénes dirigen en el término cada ámbito de un calendario: «c:<comité>» son los cargos vivos de
 * dirección del comité, los mismos de `listMyCommitteeCapabilities`, y «m:<edición>» la mesa de esa
 * edición, la misma de `listMyMacroeventSeats`. Otro ámbito no tiene dirección. Los avisos de los
 * cruces van a estas direcciones (ADR-206).
 */
export async function listScopeDirectorIds(
  termId: string,
  scopes: readonly string[],
  exec: Executor = getDb(),
): Promise<string[]> {
  const idsWith = (prefix: string) =>
    scopes.filter((scope) => scope.startsWith(prefix)).map((scope) => scope.slice(prefix.length));
  const committees = idsWith("c:");
  const editions = idsWith("m:");
  const ids = new Set<string>();
  if (committees.length > 0) {
    const rows = await exec
      .selectDistinct({ personId: committeeRoleAssignment.personId })
      .from(committeeRoleAssignment)
      .innerJoin(committeeRole, eq(committeeRole.code, committeeRoleAssignment.roleCode))
      .innerJoin(committee, eq(committee.id, committeeRoleAssignment.committeeId))
      .innerJoin(membership, eq(membership.personId, committeeRoleAssignment.personId))
      .where(
        and(
          inArray(committeeRoleAssignment.committeeId, committees),
          eq(committeeRoleAssignment.termId, termId),
          isExercisedDirection,
        ),
      );
    for (const row of rows) ids.add(row.personId);
  }
  if (editions.length > 0) {
    const rows = await exec
      .selectDistinct({ personId: appointment.personId })
      .from(appointment)
      .where(
        and(
          inArray(appointment.editionId, editions),
          eq(appointment.kind, "MACROEVENT_DIRECTOR"),
          eq(appointment.termId, termId),
        ),
      );
    for (const row of rows) ids.add(row.personId);
  }
  return [...ids].sort();
}

interface MissingRequiredRoles {
  committee: CommitteeRef;
  missing: Array<{ roleCode: string; roleLabel: string }>;
}

/**
 * Comités activos con gente en el término a los que les falta el titular de un cargo obligatorio
 * (T-2175). Un comité sin nadie todavía no cuenta: el roster llega a medias.
 */
export async function listCommitteesMissingRequiredRoles(
  termId: string,
): Promise<MissingRequiredRoles[]> {
  const db = getDb();
  const [required, populated, holders] = await Promise.all([
    db
      .select({ code: committeeRole.code, label: committeeRole.label })
      .from(committeeRole)
      .where(eq(committeeRole.required, true))
      .orderBy(asc(committeeRole.sortOrder), asc(committeeRole.label)),
    db
      .selectDistinct(refColumns)
      .from(committee)
      .innerJoin(committeeMembership, eq(committeeMembership.committeeId, committee.id))
      .where(
        and(
          inArray(committee.status, LIVE_COMMITTEE_STATUSES),
          eq(committeeMembership.termId, termId),
          isNull(committeeMembership.leftAt),
        ),
      )
      .orderBy(asc(committee.name)),
    db
      .select({
        committeeId: committeeRoleAssignment.committeeId,
        roleCode: committeeRoleAssignment.roleCode,
      })
      .from(committeeRoleAssignment)
      .where(
        and(
          eq(committeeRoleAssignment.termId, termId),
          eq(committeeRoleAssignment.coDirector, false),
          isNull(committeeRoleAssignment.endedAt),
        ),
      ),
  ]);
  if (required.length === 0) {
    return [];
  }
  const held = new Set(holders.map((row) => `${row.committeeId}:${row.roleCode}`));
  const result: MissingRequiredRoles[] = [];
  for (const row of populated) {
    const missing = required
      .filter((role) => !held.has(`${row.id}:${role.code}`))
      .map((role) => ({ roleCode: role.code, roleLabel: role.label }));
    if (missing.length > 0) {
      result.push({
        committee: liveCommitteeRef(row),
        missing,
      });
    }
  }
  return result;
}

/** Parecido del nombre (`pg_trgm`) o el texto tal cual, adentro del nombre. */
function nameMatches(q: string) {
  return or(sql`similarity(${person.fullName}, ${q}) > 0.2`, ilike(person.fullName, `%${q}%`));
}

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
  const db = getDb();
  const alreadyIn = db
    .select({ one: sql`1` })
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.personId, person.id),
        eq(committeeMembership.committeeId, committeeId),
        eq(committeeMembership.termId, termId),
        isNull(committeeMembership.leftAt),
      ),
    );
  const rows = await db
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
        notExists(alreadyIn),
        nameMatches(q),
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
 * La gente de unos comités en un término, por nombre y sin correo: lo que busca la dirección en la
 * paleta ⌘K (ADR-190). Solo mira los comités que recibe, que el llamador ya recortó a su alcance
 * (ADR-072), y a quien sigue en el comité; quien está en dos sale una vez por cada uno.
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
        eq(committeeMembership.termId, termId),
        isNull(committeeMembership.leftAt),
        isNull(person.anonymizedAt),
        nameMatches(q),
      ),
    )
    .orderBy(...byNameSimilarity(q))
    .limit(limit);
  return rows.map((row) => ({ ...row, fullName: row.fullName?.trim() ?? "" }));
}

export const rosterChangeSchema = z.object({
  personId: z.string().trim().min(1),
  roles: z.array(roleAssignmentInputSchema).default([]),
});

export type RosterChangeInput = z.infer<typeof rosterChangeSchema>;

export const removalRequestSchema = z.object({
  personId: z.string().trim().min(1),
  reason: z.string().trim().min(2).max(500),
});

export type RemovalRequestInput = z.infer<typeof removalRequestSchema>;

/** Sobre qué comité y término actúa el comando. */
export interface RosterScope {
  committeeId: string;
  termId: string;
}

/** Cómo llega el actor desde `src/app`: `people` no conoce `Permission`. */
export interface RosterActorContext {
  isAdmin: boolean;
  /** Líder técnico del comité (`COMMITTEE_LEADER`): todas las capacidades sin depender del roster. */
  allCapabilities: boolean;
}

async function directionOf(
  exec: Executor,
  personId: string,
  scope: RosterScope,
): Promise<Set<string>> {
  const rows = await exec
    .select({ capabilities: committeeRole.capabilities })
    .from(committeeRoleAssignment)
    .innerJoin(committeeRole, eq(committeeRole.code, committeeRoleAssignment.roleCode))
    .innerJoin(membership, eq(membership.personId, committeeRoleAssignment.personId))
    .where(
      and(
        eq(committeeRoleAssignment.personId, personId),
        eq(committeeRoleAssignment.committeeId, scope.committeeId),
        eq(committeeRoleAssignment.termId, scope.termId),
        isLiveDirection,
        inArray(membership.status, OPERATING_STATUSES),
      ),
    );
  return new Set(rows.flatMap((row) => row.capabilities));
}

async function committeeName(exec: Executor, committeeId: string): Promise<string> {
  const [row] = await exec
    .select({ name: committee.name })
    .from(committee)
    .where(eq(committee.id, committeeId));
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  return row.name;
}

/** Resuelve las capacidades del actor sobre el comité y exige la pedida (T-2162). */
async function requireDirection(
  ctx: CommandContext,
  scope: RosterScope,
  actor: RosterActorContext,
  capability: CommitteeCapability,
): Promise<DirectionActor> {
  const name = await committeeName(ctx.tx, scope.committeeId);
  const capabilities =
    actor.isAdmin || actor.allCapabilities
      ? new Set<string>(COMMITTEE_CAPABILITIES)
      : ctx.actor.personId
        ? await directionOf(ctx.tx, ctx.actor.personId, scope)
        : new Set<string>();
  if (!capabilities.has(capability)) {
    throw new DomainError(t("T-2162", { comité: name }));
  }
  return { isAdmin: actor.isAdmin, capabilities };
}

async function roleStates(exec: Executor, roles: RoleAssignmentInput[]): Promise<RoleState[]> {
  const wanted = normalizeRoles(roles);
  if (wanted.length === 0) {
    return [];
  }
  const catalog = await exec
    .select({
      code: committeeRole.code,
      label: committeeRole.label,
      isLeadership: committeeRole.isLeadership,
      required: committeeRole.required,
    })
    .from(committeeRole)
    .where(
      inArray(
        committeeRole.code,
        wanted.map((role) => role.roleCode),
      ),
    );
  const byCode = new Map(catalog.map((row) => [row.code, row]));
  return wanted.map((role) => {
    const known = byCode.get(role.roleCode);
    return {
      ...role,
      roleLabel: known?.label ?? role.roleCode,
      isLeadership: known?.isLeadership ?? false,
      required: known?.required ?? false,
    };
  });
}

interface TargetPerson {
  id: string;
  fullName: string;
  status: string;
}

async function targetPerson(exec: Executor, personId: string): Promise<TargetPerson> {
  const [row] = await exec
    .select({
      id: person.id,
      fullName: person.fullName,
      anonymizedAt: person.anonymizedAt,
      status: membership.status,
    })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(eq(person.id, personId));
  if (!row || row.anonymizedAt !== null) {
    throw new DomainError(t("T-032"), "personId");
  }
  return { id: row.id, fullName: row.fullName?.trim() ?? "", status: row.status };
}

async function membershipIn(exec: Executor, personId: string, scope: RosterScope) {
  const [row] = await exec
    .select()
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.personId, personId),
        eq(committeeMembership.committeeId, scope.committeeId),
        eq(committeeMembership.termId, scope.termId),
      ),
    );
  return row ?? null;
}

/** La pertenencia viva de la persona al comité, o T-2173. */
async function requireLiveMembership(
  exec: Executor,
  personId: string,
  scope: RosterScope,
): Promise<MembershipRef> {
  const row = await membershipIn(exec, personId, scope);
  if (!row || row.leftAt !== null) {
    throw new DomainError(t("T-2173"), "personId");
  }
  return row;
}

/** Las guardas de los cargos: qué puede tocar el actor y qué inhabilita a la persona. */
async function assertRolesAllowed(
  ctx: CommandContext,
  scope: RosterScope,
  direction: DirectionActor,
  change: { personId: string; current: RoleState[]; roles: RoleAssignmentInput[] },
  now: Date,
): Promise<void> {
  const { personId, current, roles } = change;
  const target = await roleStates(ctx.tx, roles);
  const error = checkRolesChange({
    actor: direction,
    isSelf: personId === ctx.actor.personId,
    current,
    target,
  });
  if (error) {
    throw new DomainError(rolesChangeMessage(error, current, target), "roles");
  }
  await assertNoInhabilities(ctx, {
    personId,
    termId: scope.termId,
    replacing: [{ kind: "COMMITTEE", scopeId: scope.committeeId }],
    wanted: await leadershipRolesOf(ctx.tx, scope.committeeId, roles),
    now,
  });
}

/**
 * Agrega al comité, en el término, a un miembro activo que no esté ya en él y tenga cupo, como
 * Miembro o con cargos. Exige `ROSTER`; los cargos pasan por las mismas guardas que un cambio.
 */
export async function addCommitteeMember(
  ctx: CommandContext,
  scope: RosterScope,
  actor: RosterActorContext,
  input: RosterChangeInput,
  now = new Date(),
): Promise<{ membershipId: string; revived: boolean }> {
  const direction = await requireDirection(ctx, scope, actor, "ROSTER");
  // El estado y el cupo se leen con el candado tomado: una baja que llega a la vez no deja una
  // pertenencia viva, y dos «Agregar» de la misma persona cuentan su cupo uno después del otro.
  await lockCommitteeChanges(ctx.tx, input.personId);
  const who = await targetPerson(ctx.tx, input.personId);
  if (who.status !== "ACTIVE") {
    throw new DomainError(t("T-2164"), "personId");
  }
  const existing = await membershipIn(ctx.tx, who.id, scope);
  if (existing && existing.leftAt === null) {
    throw new DomainError(t("T-2165", { nombre: who.fullName }), "personId");
  }
  const [live] = await ctx.tx
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.personId, who.id),
        eq(committeeMembership.termId, scope.termId),
        isNull(committeeMembership.leftAt),
      ),
    );
  const max = await requireConfig("committees.max");
  if ((live?.n ?? 0) >= max) {
    throw new DomainError(t("T-2166", { nombre: who.fullName, max }), "personId");
  }
  await assertRolesAllowed(
    ctx,
    scope,
    direction,
    { personId: who.id, current: [], roles: input.roles },
    now,
  );
  if (existing) {
    await ctx.tx
      .update(committeeMembership)
      .set({ leftAt: null, joinedAt: now, transferredIn: false })
      .where(eq(committeeMembership.id, existing.id));
  }
  const member =
    existing ??
    (await createCommitteeMembership(ctx.tx, {
      personId: who.id,
      committeeId: scope.committeeId,
      termId: scope.termId,
      transferredIn: false,
      joinedAt: now,
    }));
  const change = await replaceRoles(ctx.tx, member, input.roles, now);
  await ctx.audit({
    action: "committee-membership.added",
    entityType: "person",
    entityId: who.id,
    after: {
      committeeId: scope.committeeId,
      termId: scope.termId,
      roles: change.after,
      revived: existing !== null,
      effectiveAt: now.toISOString(),
    },
  });
  const committees = await liveCommitteesPayload(ctx.tx, who.id, scope.termId);
  await emitCommitteesChanged(ctx, who.id, scope.termId, committees);
  return { membershipId: member.id, revived: existing !== null };
}

/** Deja los cargos de un miembro del comité como dice la lista. Exige `ROSTER` y las guardas de cargos. */
export async function setMemberRoles(
  ctx: CommandContext,
  scope: RosterScope,
  actor: RosterActorContext,
  input: RosterChangeInput,
  now = new Date(),
): Promise<{ changed: boolean }> {
  const direction = await requireDirection(ctx, scope, actor, "ROSTER");
  // La aprobación de un cambio de comité copia estos cargos al término siguiente con el mismo candado
  // (ADR-121): una espera a la otra.
  await lockCommitteeChanges(ctx.tx, input.personId);
  const who = await targetPerson(ctx.tx, input.personId);
  const member = await requireLiveMembership(ctx.tx, who.id, scope);
  const current = (await listLiveRolesByMembership(ctx.tx, [member.id])).get(member.id) ?? [];
  await assertRolesAllowed(
    ctx,
    scope,
    direction,
    { personId: who.id, current, roles: input.roles },
    now,
  );
  const change = await replaceRoles(ctx.tx, member, input.roles, now);
  if (!change.changed) {
    return { changed: false };
  }
  await ctx.audit({
    action: "committee-roles.set",
    entityType: "person",
    entityId: who.id,
    before: { committeeId: scope.committeeId, termId: scope.termId, roles: change.before },
    after: { committeeId: scope.committeeId, termId: scope.termId, roles: change.after },
  });
  const committees = await liveCommitteesPayload(ctx.tx, who.id, scope.termId);
  await emitCommitteesChanged(ctx, who.id, scope.termId, committees);
  return { changed: true };
}

/**
 * Pide a GH que retire a alguien del comité: no cierra la pertenencia; `crm` convierte el evento en una
 * tarea sin responsable y en una interacción. Exige `ROSTER`; nadie pide su propio retiro por acá.
 */
export async function requestCommitteeRemoval(
  ctx: CommandContext,
  scope: RosterScope,
  actor: RosterActorContext,
  input: RemovalRequestInput,
): Promise<void> {
  await requireDirection(ctx, scope, actor, "ROSTER");
  const who = await targetPerson(ctx.tx, input.personId);
  if (who.id === ctx.actor.personId && !actor.isAdmin) {
    throw new DomainError(t("T-2163"), "personId");
  }
  await requireLiveMembership(ctx.tx, who.id, scope);
  await ctx.audit({
    action: "committee-membership.removal-requested",
    entityType: "person",
    entityId: who.id,
    after: { committeeId: scope.committeeId, termId: scope.termId, reason: input.reason },
  });
  await ctx.emit(
    eventOf(committeeRemovalRequested, {
      actorId: ctx.actor.personId,
      personId: who.id,
      committeeId: scope.committeeId,
      termId: scope.termId,
      reason: input.reason,
    }),
  );
}
