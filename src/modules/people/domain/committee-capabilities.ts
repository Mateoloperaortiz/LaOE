import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { cache } from "react";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import {
  appointment,
  committee,
  committeeMembership,
  committeeRole,
  committeeRoleAssignment,
  membership,
} from "../schema";
import { type CommitteeCapability, parseCapabilities } from "./capabilities";
import type { RoleView } from "./committee-direction-pure";
import {
  type CommitteeRef,
  committeeRefColumns,
  LIVE_COMMITTEE_STATUSES,
  liveCommitteeMembershipIn,
  toCommitteeRef,
} from "./committees";

/** Quien está en licencia conserva las capacidades de su cargo de mesa (Regl. art. 27 par. 9; ADR-060). */
const DIRECTION_STATUSES = ["ACTIVE", "HONORARY", "ON_LEAVE"] as const;

/** Un cargo vivo de dirección. */
export const isLiveDirection = and(
  isNull(committeeRoleAssignment.endedAt),
  eq(committeeRole.isLeadership, true),
);

/** El mismo, de quien puede ejercerlo y en un comité que sigue vivo. */
const isExercisedDirection = and(
  isLiveDirection,
  inArray(committee.status, LIVE_COMMITTEE_STATUSES),
  inArray(membership.status, DIRECTION_STATUSES),
);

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
        ...committeeRefColumns,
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
          committee: toCommitteeRef(row),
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
 * Quiénes dirigen en el término cada ámbito de un calendario (ADR-206): «c:<comité>» es la dirección de
 * `listMyCommitteeCapabilities` y «m:<edición>» la mesa de `listMyMacroeventSeats`.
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

export interface MissingRequiredRoles {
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
      .selectDistinct(committeeRefColumns)
      .from(committee)
      .innerJoin(committeeMembership, eq(committeeMembership.committeeId, committee.id))
      .where(
        and(inArray(committee.status, LIVE_COMMITTEE_STATUSES), liveCommitteeMembershipIn(termId)),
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
        committee: toCommitteeRef(row),
        missing,
      });
    }
  }
  return result;
}
