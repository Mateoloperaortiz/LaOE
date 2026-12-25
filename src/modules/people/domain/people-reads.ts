import { and, asc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { containsText, resembles } from "@/db/filters";
import type { Executor } from "@/db/tx";
import { listEntityAuditFacts } from "@/modules/system";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { committeeMembership, membership, membershipEvent, person } from "../schema";
import {
  canParticipate,
  type MembershipStatus,
  OPERATING_STATUSES,
  SIGN_IN_STATUSES,
} from "./access-pure";
import {
  presenceCommitteeIntervals,
  presenceStatusChanges,
} from "./presence-membership-history-pure";

// Buscar y nombrar personas, y el estado de su membresía en la OE. Quién entra a la casa está en
// `sign-in-members.ts`; las pertenencias y los cargos de un término, en `term-members.ts`.

interface PersonRef {
  id: string;
  fullName: string;
  email: string;
}

const refColumns = { id: person.id, fullName: person.fullName, email: person.email };

/** Sin nombre todavía, el nombre va vacío. */
function named<Row extends { fullName: string | null }>(row: Row): Row & { fullName: string } {
  return { ...row, fullName: row.fullName ?? "" };
}

/** Las personas de estos ids, que pueden venir repetidos o nulos. */
export async function getPeopleByIds(
  ids: Iterable<string | null | undefined>,
  exec: Executor = getDb(),
): Promise<Map<string, PersonRef>> {
  const wanted = uniqueIds(ids);
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = await exec.select(refColumns).from(person).where(inArray(person.id, wanted));
  return new Map(rows.map((row) => [row.id, named(row)]));
}

/** Persona con membresía (cualquier estado) por correo; para otorgar permisos. */
export async function findMemberByEmail(email: string): Promise<PersonRef | null> {
  const [row] = await getDb()
    .select(refColumns)
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(eq(person.email, email))
    .limit(1);
  return row ? named(row) : null;
}

/** Cualquier persona por correo normalizado (prospectos incluidos); para vincular respuestas de formularios. */
export async function findPersonByEmail(
  email: string,
): Promise<(PersonRef & { stage: string; kind: string }) | null> {
  const [row] = await getDb()
    .select({ ...refColumns, stage: person.stage, kind: person.kind })
    .from(person)
    .where(eq(person.email, email))
    .limit(1);
  return row ? named(row) : null;
}

/** Búsqueda por similitud (pg_trgm) sobre nombre y correo, para la paleta ⌘K y los listados. */
export async function searchPeople(q: string, limit = 8): Promise<PersonRef[]> {
  const rows = await getDb()
    .select(refColumns)
    .from(person)
    .where(or(resembles(person.fullName, q), containsText(q, person.email)))
    .orderBy(
      sql`greatest(similarity(${person.fullName}, ${q}), similarity(${person.email}, ${q})) desc`,
    )
    .limit(limit);
  return rows.map(named);
}

export interface MembershipRef {
  status: MembershipStatus;
  firstTermId: string;
}

/** Estado y primer término de la membresía; null si la persona no tiene membresía. */
export async function getMembershipRef(
  personId: string,
  exec: Executor = getDb(),
): Promise<MembershipRef | null> {
  const [row] = await exec
    .select({ status: membership.status, firstTermId: membership.firstTermId })
    .from(membership)
    .where(eq(membership.personId, personId))
    .limit(1);
  return row ?? null;
}

/** Si la persona participa hoy, con la membresía activa u honoraria leída de la base. */
export async function isOperative(personId: string, exec: Executor = getDb()): Promise<boolean> {
  return canParticipate((await getMembershipRef(personId, exec))?.status);
}

/** Historia mínima de elegibilidad presencial; se lee por la conexión del comando que la usa. */
export async function getPresenceMembershipHistory(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
) {
  const [member] = await exec
    .select()
    .from(membership)
    .where(eq(membership.personId, personId))
    .limit(1);
  if (!member) return null;
  const changes = await exec
    .select({
      at: membershipEvent.at,
      from: membershipEvent.fromStatus,
      to: membershipEvent.toStatus,
    })
    .from(membershipEvent)
    .where(eq(membershipEvent.membershipId, member.id))
    .orderBy(asc(membershipEvent.at));
  const committees = await exec
    .select({
      committeeId: committeeMembership.committeeId,
      joinedAt: committeeMembership.joinedAt,
      leftAt: committeeMembership.leftAt,
      createdAt: committeeMembership.createdAt,
    })
    .from(committeeMembership)
    .where(and(eq(committeeMembership.personId, personId), eq(committeeMembership.termId, termId)));
  const audits = await listEntityAuditFacts(
    "person",
    personId,
    ["committee-membership.set", "committee-membership.added", "committee-membership.closed"],
    exec,
  );
  return {
    firstTermId: member.firstTermId,
    joinedAt: member.createdAt,
    status: member.status,
    changes: presenceStatusChanges({ createdAt: member.createdAt, status: member.status, changes }),
    committees: presenceCommitteeIntervals(committees, audits, termId),
  };
}

interface MemberRef {
  id: string;
  fullName: string;
  preferredName: string | null;
  status: MembershipStatus;
}

/** Búsqueda por nombre sin correo, para el anfitrión y la alta manual (los líderes no ven correos). */
export async function searchMembersByName(q: string, limit = 8): Promise<MemberRef[]> {
  const rows = await getDb()
    .select({
      id: person.id,
      fullName: person.fullName,
      preferredName: person.preferredName,
      status: membership.status,
    })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(resembles(person.fullName, q))
    .orderBy(sql`similarity(${person.fullName}, ${q}) desc`)
    .limit(limit);
  return rows.map(named);
}

export interface ActiveMemberRef {
  personId: string;
  fullName: string;
  preferredName: string | null;
  firstTermId: string;
  anonymized: boolean;
}

/**
 * Miembros activos con su primer término: nuevos y veteranos de los tableros (ADR-008). Con
 * `includeHonorary`, también los honorarios: la audiencia de los push (ADR-038).
 */
export async function listActiveMemberRefs({
  includeHonorary = false,
}: {
  includeHonorary?: boolean;
} = {}): Promise<ActiveMemberRef[]> {
  const rows = await getDb()
    .select({
      personId: person.id,
      fullName: person.fullName,
      preferredName: person.preferredName,
      firstTermId: membership.firstTermId,
      anonymizedAt: person.anonymizedAt,
    })
    .from(membership)
    .innerJoin(person, eq(person.id, membership.personId))
    .where(
      includeHonorary
        ? inArray(membership.status, OPERATING_STATUSES)
        : eq(membership.status, "ACTIVE"),
    );
  return rows.map(({ anonymizedAt, ...row }) => ({
    ...named(row),
    anonymized: anonymizedAt !== null,
  }));
}

interface MemberStatusRef {
  personId: string;
  fullName: string;
  status: MembershipStatus;
  anonymized: boolean;
}

/** Los miembros con alguno de estos estados, con su estado. */
export async function listMemberRefsByStatus(
  statuses: ReadonlyArray<MembershipStatus>,
): Promise<MemberStatusRef[]> {
  if (statuses.length === 0) {
    return [];
  }
  const rows = await getDb()
    .select({
      personId: person.id,
      fullName: person.fullName,
      status: membership.status,
      anonymizedAt: person.anonymizedAt,
    })
    .from(membership)
    .innerJoin(person, eq(person.id, membership.personId))
    .where(inArray(membership.status, statuses));
  return rows.map(({ anonymizedAt, ...row }) => ({
    ...named(row),
    anonymized: anonymizedAt !== null,
  }));
}

interface MemberByEmail {
  id: string;
  fullName: string;
  status: MembershipStatus;
}

/** Miembros por correo institucional (en minúsculas), para importar grupos desde un CSV. */
export async function findMembersByEmails(emails: string[]): Promise<Map<string, MemberByEmail>> {
  const wanted = [...new Set(emails.map((email) => email.trim().toLowerCase()))].filter(Boolean);
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = await getDb()
    .select({
      id: person.id,
      email: person.email,
      fullName: person.fullName,
      status: membership.status,
    })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(inArray(person.email, wanted));
  return new Map(
    rows.map((row) => [
      row.email,
      { id: row.id, fullName: row.fullName ?? "", status: row.status },
    ]),
  );
}

/**
 * Todas las personas con membresía — cualquier estado, la historia de egresados también cuenta
 * (ADR-030) — paginadas por cursor para la conciliación histórica de insignias (ADR-067).
 */
export async function listMembershipPersonIds(
  cursor: string | null,
  limit: number,
  exec: Executor = getDb(),
): Promise<string[]> {
  const rows = await exec
    .select({ personId: membership.personId })
    .from(membership)
    .where(cursor ? gt(membership.personId, cursor) : undefined)
    .orderBy(asc(membership.personId))
    .limit(limit);
  return rows.map((row) => row.personId);
}

interface MembershipStatusRef {
  fullName: string;
  status: MembershipStatus;
}

/** Nombre y estado de membresía de varias personas (para las altas en grupos de trabajo). */
export async function listMembershipStatuses(
  personIds: string[],
): Promise<Map<string, MembershipStatusRef>> {
  const ids = uniqueIds(personIds);
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await getDb()
    .select({ id: person.id, fullName: person.fullName, status: membership.status })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(inArray(person.id, ids));
  return new Map(rows.map((row) => [row.id, { fullName: row.fullName ?? "", status: row.status }]));
}

interface MailingRef {
  id: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  email: string;
  personalEmail: string | null;
  stage: (typeof person.$inferSelect)["stage"];
  /** Nulo cuando la persona nunca tuvo membresía (prospectos, postulantes, contactos externos). */
  membershipStatus: MembershipStatus | null;
  anonymized: boolean;
}

/** Datos de contacto y estado de varias personas, para renderizar y dirigir una campaña. */
export async function listMailingRefs(personIds: string[]): Promise<Map<string, MailingRef>> {
  const ids = uniqueIds(personIds);
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await getDb()
    .select({
      id: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      preferredName: person.preferredName,
      email: person.email,
      personalEmail: person.personalEmail,
      stage: person.stage,
      membershipStatus: membership.status,
      anonymizedAt: person.anonymizedAt,
    })
    .from(person)
    .leftJoin(membership, eq(membership.personId, person.id))
    .where(inArray(person.id, ids));
  return new Map(
    rows.map(({ anonymizedAt, ...row }) => [row.id, { ...row, anonymized: anonymizedAt !== null }]),
  );
}

/** Alcance de agenda de miembros con acceso vigente, también cuando no pertenecen a ningún comité. */
export async function listMemberAgendaScopes(personIds: string[], exec: Executor = getDb()) {
  if (!personIds.length) return [];
  return exec
    .select({
      personId: membership.personId,
      status: membership.status,
      firstTermId: membership.firstTermId,
      committeeId: committeeMembership.committeeId,
      committeeTermId: committeeMembership.termId,
    })
    .from(membership)
    .innerJoin(person, eq(person.id, membership.personId))
    .leftJoin(
      committeeMembership,
      and(
        eq(committeeMembership.personId, membership.personId),
        isNull(committeeMembership.leftAt),
      ),
    )
    .where(
      and(
        inArray(membership.personId, personIds),
        inArray(membership.status, SIGN_IN_STATUSES),
        isNull(person.anonymizedAt),
      ),
    );
}
