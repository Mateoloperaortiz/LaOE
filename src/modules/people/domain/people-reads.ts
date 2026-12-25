import { and, asc, eq, gt, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { listEntityAuditFacts } from "@/modules/system";
import { uniqueIds } from "@/shared/lib/unique-ids";
import {
  appointment,
  committee,
  committeeMembership,
  membership,
  membershipEvent,
  membershipTerm,
  person,
} from "../schema";
import { canParticipate, OPERATING_STATUSES } from "./access-pure";
import { LIVE_COMMITTEE_STATUSES, liveMembershipIn } from "./committees";
import { isNewMemberInTerm } from "./new-member-pure";
import {
  presenceCommitteeIntervals,
  presenceStatusChanges,
} from "./presence-membership-history-pure";
import { type MembershipStatus, SIGN_IN_STATUSES } from "./reads";

// Lecturas de personas para otros módulos y para la paleta.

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

/** Parecido del nombre (`pg_trgm`) o el texto tal cual, adentro del nombre. */
export function nameMatches(q: string) {
  return or(sql`similarity(${person.fullName}, ${q}) > 0.2`, ilike(person.fullName, `%${q}%`));
}

/** Búsqueda por similitud (pg_trgm) sobre nombre y correo, para la paleta ⌘K y los listados. */
export async function searchPeople(q: string, limit = 8): Promise<PersonRef[]> {
  const rows = await getDb()
    .select(refColumns)
    .from(person)
    .where(or(nameMatches(q), ilike(person.email, `%${q}%`)))
    .orderBy(
      sql`greatest(similarity(${person.fullName}, ${q}), similarity(${person.email}, ${q})) desc`,
    )
    .limit(limit);
  return rows.map(named);
}

// Lecturas para participación (ADR-035): se resuelven fuera de la transacción del check-in.

interface MembershipRef {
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

/** Comités de la persona en un término, solo pertenencias vigentes (leftAt nulo). */
export async function listCommitteeIdsForPersonInTerm(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
): Promise<string[]> {
  const rows = await exec
    .select({ committeeId: committeeMembership.committeeId })
    .from(committeeMembership)
    .where(and(eq(committeeMembership.personId, personId), liveMembershipIn(termId)));
  return rows.map((row) => row.committeeId);
}

interface TermCommitteeMember {
  personId: string;
  committeeId: string;
  status: MembershipStatus;
  joinedAt: Date | null;
  leftAt: Date | null;
}

/** Pertenencias de un término con el estado de la membresía: los elegibles del score de comité (ADR-005, ADR-009). */
export async function listTermCommitteeMembers(
  termId: string,
  exec: Executor = getDb(),
  options: { liveCommitteesOnly?: boolean } = {},
): Promise<TermCommitteeMember[]> {
  return exec
    .select({
      personId: committeeMembership.personId,
      committeeId: committeeMembership.committeeId,
      status: membership.status,
      joinedAt: committeeMembership.joinedAt,
      leftAt: committeeMembership.leftAt,
    })
    .from(committeeMembership)
    .innerJoin(membership, eq(membership.personId, committeeMembership.personId))
    .where(
      and(
        eq(committeeMembership.termId, termId),
        options.liveCommitteesOnly
          ? inArray(
              committeeMembership.committeeId,
              exec
                .select({ id: committee.id })
                .from(committee)
                .where(inArray(committee.status, LIVE_COMMITTEE_STATUSES)),
            )
          : undefined,
      ),
    );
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
    .where(nameMatches(q))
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
export async function listActiveMemberRefs(includeHonorary = false): Promise<ActiveMemberRef[]> {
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

// Lecturas para permanencia (ADR-036): el roster del término con la condición de cada persona.

export interface TermRosterRow {
  personId: string;
  status: MembershipStatus;
  firstTermId: string;
  /** Prueba en todos los comités (fila de `membership_term` sin comité). */
  probation: boolean;
  /** Prueba fijada solo para este comité (ADR-060). */
  committeeProbation: boolean;
  /** Se reporta como activo aunque sea su primer término (Est. art. 5 par. 1; ADR-060). */
  reportAsVeteran: boolean;
  resumedNew: boolean;
  /** Nuevo para la permanencia (`isNewMemberInTerm`), que no es «ingresó en este término» (`firstTermId`). */
  isNew: boolean;
  committeeReportAsVeteran: boolean;
  committeeId: string;
  roleCode: string;
  transferredIn: boolean;
  joinedAt: Date | null;
  leftAt: Date | null;
}

/** Una fila por pertenencia del término, con estado, primer término y condición de prueba; opcionalmente solo algunas personas. */
export async function listTermRoster(
  termId: string,
  personIds?: string[],
  exec: Executor = getDb(),
): Promise<TermRosterRow[]> {
  if (personIds && personIds.length === 0) {
    return [];
  }
  const personTerm = alias(membershipTerm, "person_term");
  const committeeTerm = alias(membershipTerm, "committee_term");
  const rows = await exec
    .select({
      personId: committeeMembership.personId,
      status: membership.status,
      firstTermId: membership.firstTermId,
      probation: personTerm.probation,
      reportAsVeteran: personTerm.reportAsVeteran,
      resumedNew: personTerm.resumedNew,
      committeeReportAsVeteran: committeeTerm.reportAsVeteran,
      resumedTransfer: committeeTerm.resumedTransfer,
      committeeProbation: committeeTerm.probation,
      committeeId: committeeMembership.committeeId,
      roleCode: committeeMembership.roleCode,
      transferredIn: committeeMembership.transferredIn,
      joinedAt: committeeMembership.joinedAt,
      leftAt: committeeMembership.leftAt,
    })
    .from(committeeMembership)
    .innerJoin(membership, eq(membership.personId, committeeMembership.personId))
    .leftJoin(
      personTerm,
      and(
        eq(personTerm.personId, committeeMembership.personId),
        eq(personTerm.termId, committeeMembership.termId),
        isNull(personTerm.committeeId),
      ),
    )
    .leftJoin(
      committeeTerm,
      and(
        eq(committeeTerm.personId, committeeMembership.personId),
        eq(committeeTerm.termId, committeeMembership.termId),
        eq(committeeTerm.committeeId, committeeMembership.committeeId),
      ),
    )
    .where(
      and(
        eq(committeeMembership.termId, termId),
        personIds ? inArray(committeeMembership.personId, personIds) : undefined,
      ),
    );
  return rows.map((row) => {
    const reportAsVeteran = row.reportAsVeteran ?? false;
    const resumedNew = row.resumedNew ?? false;
    return {
      ...row,
      probation: row.probation ?? false,
      reportAsVeteran,
      resumedNew,
      isNew: isNewMemberInTerm(
        { firstTermId: row.firstTermId, resumedNew, reportAsVeteran },
        termId,
      ),
      committeeReportAsVeteran: row.committeeReportAsVeteran ?? false,
      committeeProbation: row.committeeProbation ?? false,
      transferredIn: row.transferredIn || (row.resumedTransfer ?? false),
    };
  });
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

interface TermAppointment {
  personId: string;
  kind: (typeof appointment.$inferSelect)["kind"];
  committeeId: string | null;
  title: string | null;
}

/** Cargos de junta y de GH del término: lideran los comités de trabajo y evalúan grupos. */
export async function listAppointmentsForTerm(termId: string): Promise<TermAppointment[]> {
  return getDb()
    .select({
      personId: appointment.personId,
      kind: appointment.kind,
      committeeId: appointment.committeeId,
      title: appointment.title,
    })
    .from(appointment)
    .where(eq(appointment.termId, termId));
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

/** Nombre y estado de membresía de varias personas (para las altas en grupos de trabajo). */
export async function listMembershipStatuses(
  personIds: string[],
): Promise<Map<string, MembershipStatusRef>> {
  const ids = [...new Set(personIds)];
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

// Lecturas para comunicaciones: a quién y a qué correo escribirle.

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
  const ids = [...new Set(personIds)];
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
