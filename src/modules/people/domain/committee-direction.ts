import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireRow } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { committeeRemovalRequested } from "@/domain-events/people";
import { requireConfig } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  committee,
  committeeMembership,
  committeeRole,
  committeeRoleAssignment,
  membership,
  person,
} from "../schema";
import { OPERATING_STATUSES } from "./access-pure";
import { COMMITTEE_CAPABILITIES, type CommitteeCapability } from "./capabilities";
import { isLiveDirection } from "./committee-capabilities";
import {
  checkRolesChange,
  type DirectionActor,
  type RoleState,
  rolesChangeMessage,
} from "./committee-direction-pure";
import {
  changeRoles,
  createCommitteeMembership,
  emitCommitteesChanged,
  findCommitteeMembership,
  lockCommitteeChanges,
  requireLiveCommitteeMembership,
} from "./committee-memberships";
import {
  listLiveRolesByMembership,
  normalizeRoles,
  type RoleAssignmentInput,
  replaceRoles,
  roleAssignmentInputSchema,
} from "./committee-role-assignments";
import { liveCommitteeMembershipIn } from "./committees";
import { assertNoInhabilities, leadershipRolesOf } from "./inhabilities";

// La dirección del comité (ADR-058). Las guardas releen la dirección de los datos aunque la página ya
// la haya comprobado (ADR-011). `people` no conoce `Permission`: ADMIN y el líder técnico llegan desde
// `src/app` con todas las capacidades.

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

export interface RosterActorContext {
  isAdmin: boolean;
  /** Líder técnico del comité (`COMMITTEE_LEADER`): todas las capacidades sin depender del roster. */
  allCapabilities: boolean;
}

async function capabilitiesOn(
  ctx: CommandContext,
  scope: RosterScope,
  actor: RosterActorContext,
): Promise<Set<string>> {
  if (actor.isAdmin || actor.allCapabilities) {
    return new Set(COMMITTEE_CAPABILITIES);
  }
  if (!ctx.actor.personId) {
    return new Set();
  }
  const rows = await ctx.tx
    .select({ capabilities: committeeRole.capabilities })
    .from(committeeRoleAssignment)
    .innerJoin(committeeRole, eq(committeeRole.code, committeeRoleAssignment.roleCode))
    .innerJoin(membership, eq(membership.personId, committeeRoleAssignment.personId))
    .where(
      and(
        eq(committeeRoleAssignment.personId, ctx.actor.personId),
        eq(committeeRoleAssignment.committeeId, scope.committeeId),
        eq(committeeRoleAssignment.termId, scope.termId),
        isLiveDirection,
        inArray(membership.status, OPERATING_STATUSES),
      ),
    );
  return new Set(rows.flatMap((row) => row.capabilities));
}

/** Resuelve las capacidades del actor sobre el comité y exige la pedida (T-2162). */
async function requireDirection(
  ctx: CommandContext,
  scope: RosterScope,
  actor: RosterActorContext,
  capability: CommitteeCapability,
): Promise<DirectionActor> {
  const { name } = await requireRow(
    ctx.tx
      .select({ name: committee.name })
      .from(committee)
      .where(eq(committee.id, scope.committeeId)),
  );
  const capabilities = await capabilitiesOn(ctx, scope, actor);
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
  const existing = await findCommitteeMembership(ctx.tx, { personId: who.id, ...scope });
  if (existing && existing.leftAt === null) {
    throw new DomainError(t("T-2165", { nombre: who.fullName }), "personId");
  }
  const committeeCount = await ctx.tx.$count(
    committeeMembership,
    and(eq(committeeMembership.personId, who.id), liveCommitteeMembershipIn(scope.termId)),
  );
  const max = await requireConfig("committees.max");
  if (committeeCount >= max) {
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
  await emitCommitteesChanged(ctx, who.id, scope.termId);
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
  const member = await requireLiveCommitteeMembership(ctx.tx, who.id, scope);
  const current = (await listLiveRolesByMembership(ctx.tx, [member.id])).get(member.id) ?? [];
  await assertRolesAllowed(
    ctx,
    scope,
    direction,
    { personId: who.id, current, roles: input.roles },
    now,
  );
  return changeRoles(ctx, member, input.roles, now);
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
  await requireLiveCommitteeMembership(ctx.tx, who.id, scope);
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
