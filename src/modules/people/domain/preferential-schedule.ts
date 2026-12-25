import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tLabels, tList } from "@/shared/copy";
import {
  appointment,
  committee,
  committeeRole,
  committeeRoleAssignment,
  macroeventRole,
  person,
} from "../schema";
import { APPOINTMENT_KINDS } from "./appointment-kinds";
import { withEditionLabels } from "./appointments";
import { blockedBenefits } from "./benefits";
import { BOARD_SEATS } from "./board-seats";
import { assignedRoleLabel } from "./committee-direction-pure";

// Horario preferencial (Regl. art. 73; ADR-060): junta, mesas directivas (máximo seis por comité,
// titulares antes que codirecciones) y directores de macroevento del término. Es un exporte con
// datos personales: correo institucional para acreditarlo ante la Universidad.

/** Máximo de personas con horario preferencial por CIC o CE (Regl. art. 73). */
const MAX_PREFERENTIAL_PER_COMMITTEE = 6;

const KIND_ORDER = ["BOARD", "COMMITTEE", "MACROEVENT"] as const;

export interface PreferentialRow {
  id: string;
  personId: string;
  name: string;
  email: string;
  kind: (typeof KIND_ORDER)[number];
  scope: string;
  roleLabel: string;
}

/** De la mesa de cada comité, las primeras seis personas, una sola vez cada una. */
function withinCommitteeCap<Row extends { committeeId: string; personId: string }>(
  rows: readonly Row[],
): Row[] {
  const perCommittee = new Map<string, Set<string>>();
  return rows.filter((row) => {
    const seen = perCommittee.get(row.committeeId) ?? new Set<string>();
    if (seen.has(row.personId) || seen.size >= MAX_PREFERENTIAL_PER_COMMITTEE) {
      return false;
    }
    seen.add(row.personId);
    perCommittee.set(row.committeeId, seen);
    return true;
  });
}

export async function listPreferentialSchedule(termId: string): Promise<PreferentialRow[]> {
  const db = getDb();
  const [appointments, roles] = await Promise.all([
    db
      .select({
        id: appointment.id,
        personId: appointment.personId,
        kind: appointment.kind,
        editionId: appointment.editionId,
        roleLabel: macroeventRole.label,
        coDirector: appointment.coDirector,
        name: person.fullName,
        email: person.email,
      })
      .from(appointment)
      .innerJoin(person, eq(person.id, appointment.personId))
      .leftJoin(macroeventRole, eq(macroeventRole.code, appointment.roleCode))
      .where(
        and(
          eq(appointment.termId, termId),
          inArray(appointment.kind, [...BOARD_SEATS, "MACROEVENT_DIRECTOR"]),
        ),
      ),
    db
      .select({
        id: committeeRoleAssignment.id,
        personId: committeeRoleAssignment.personId,
        committeeId: committeeRoleAssignment.committeeId,
        committeeName: committee.name,
        roleLabel: committeeRole.label,
        sortOrder: committeeRole.sortOrder,
        coDirector: committeeRoleAssignment.coDirector,
        name: person.fullName,
        email: person.email,
      })
      .from(committeeRoleAssignment)
      .innerJoin(committeeRole, eq(committeeRole.code, committeeRoleAssignment.roleCode))
      .innerJoin(committee, eq(committee.id, committeeRoleAssignment.committeeId))
      .innerJoin(person, eq(person.id, committeeRoleAssignment.personId))
      .where(
        and(
          eq(committeeRoleAssignment.termId, termId),
          isNull(committeeRoleAssignment.endedAt),
          eq(committeeRole.isLeadership, true),
        ),
      )
      .orderBy(
        asc(committee.name),
        asc(committeeRoleAssignment.coDirector),
        asc(committeeRole.sortOrder),
      ),
  ]);
  const blocked = await blockedBenefits(
    [...new Set([...appointments, ...roles].map((row) => row.personId))],
    termId,
  );
  const boardLabels = tLabels("T-444", APPOINTMENT_KINDS);
  const isAllowed = (row: { personId: string }) => !blocked.has(row.personId);
  const allowed = await withEditionLabels(appointments.filter(isAllowed));
  const appointed = allowed.map((row): PreferentialRow => {
    const holder = { id: row.id, personId: row.personId, name: row.name ?? "", email: row.email };
    return row.kind === "MACROEVENT_DIRECTOR"
      ? {
          ...holder,
          kind: "MACROEVENT",
          scope: row.editionLabel ?? "",
          roleLabel: assignedRoleLabel(row.roleLabel ?? "", row.coDirector),
        }
      : {
          ...holder,
          kind: "BOARD",
          scope: preferentialKindLabel("BOARD"),
          roleLabel: boardLabels[row.kind] ?? row.kind,
        };
  });
  const seated = withinCommitteeCap(roles.filter(isAllowed)).map(
    (row): PreferentialRow => ({
      id: row.id,
      personId: row.personId,
      name: row.name ?? "",
      email: row.email,
      kind: "COMMITTEE",
      scope: row.committeeName,
      roleLabel: assignedRoleLabel(row.roleLabel, row.coDirector),
    }),
  );
  return [...appointed, ...seated].sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      a.scope.localeCompare(b.scope, "es") ||
      a.name.localeCompare(b.name, "es"),
  );
}

export function preferentialKindLabel(kind: PreferentialRow["kind"]): string {
  const [, , , , , board, committeeDirection, macroevent] = tList("T-2323");
  if (kind === "BOARD") return board;
  return kind === "COMMITTEE" ? committeeDirection : macroevent;
}
