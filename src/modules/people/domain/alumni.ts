import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getEnv } from "@/env";
import { listAllTerms } from "@/modules/terms";
import { dateKeyIn } from "@/shared/lib/dates";
import {
  appointment,
  committee,
  committeeMembership,
  committeeRole,
  macroeventRole,
  membership,
  person,
} from "../schema";
import { type AppointmentLabelInput, editionLabelsFor } from "./appointments";
import { liveConsentExists } from "./consents";
import { appointmentHistoryEntry, type RoleHistoryEntry } from "./role-history";

// Galería de egresados (ADR-030): quienes salieron, con consentimiento MEMORIAL vivo y sin anonimizar,
// agrupados por el año de salida; la foto solo con consentimiento de directorio.

interface AlumniEntry {
  personId: string;
  fullName: string;
  photoAssetId: string | null;
  /** "A3 · General", sin repetir comités. */
  committees: string[];
  appointments: Array<AppointmentLabelInput & { termCode: string }>;
  roleHistory: RoleHistoryEntry[];
  fromTermCode: string | null;
  toTermCode: string | null;
}

interface AlumniYear {
  year: number;
  entries: AlumniEntry[];
}

/** El año en que salió: por la fecha de la baja, por su último término o, sin ninguno, el de hoy. */
function exitYear(endedAt: Date | null, lastTermCode: string | null, timeZone: string): number {
  const key = endedAt ? dateKeyIn(timeZone, endedAt) : lastTermCode;
  return key ? Number.parseInt(key.slice(0, 4), 10) : new Date().getUTCFullYear();
}

/** Una línea por comité, con el cargo más alto que tuvo ahí. */
function committeeLines(
  rows: ReadonlyArray<{ name: string; role: string; isLeadership: boolean }>,
): string[] {
  const lines = new Map<string, string>();
  for (const { name, role, isLeadership } of rows) {
    const current = lines.get(name);
    if (!current || (isLeadership && !current.includes(role))) {
      lines.set(name, `${name} · ${role}`);
    }
  }
  return [...lines.values()];
}

export async function listAlumniByYear(): Promise<AlumniYear[]> {
  const db = getDb();
  const timeZone = getEnv().APP_TIMEZONE;
  const [people, terms] = await Promise.all([
    db
      .select({
        id: person.id,
        fullName: person.fullName,
        photoAssetId: person.photoAssetId,
        endedAt: membership.endedAt,
        firstTermId: membership.firstTermId,
        lastTermId: membership.lastTermId,
        photoAllowed: liveConsentExists("DIRECTORY_PHOTO"),
      })
      .from(person)
      .innerJoin(membership, eq(membership.personId, person.id))
      .where(
        and(eq(person.stage, "ALUMNI"), isNull(person.anonymizedAt), liveConsentExists("MEMORIAL")),
      )
      .orderBy(asc(person.fullName)),
    listAllTerms(),
  ]);
  if (people.length === 0) {
    return [];
  }
  const ids = people.map((row) => row.id);
  const [committees, appointments] = await Promise.all([
    db
      .select({
        personId: committeeMembership.personId,
        name: committee.name,
        role: committeeRole.label,
        isLeadership: committeeRole.isLeadership,
      })
      .from(committeeMembership)
      .innerJoin(committee, eq(committee.id, committeeMembership.committeeId))
      .innerJoin(committeeRole, eq(committeeRole.code, committeeMembership.roleCode))
      .where(inArray(committeeMembership.personId, ids))
      .orderBy(asc(committee.name)),
    db
      .select({
        id: appointment.id,
        personId: appointment.personId,
        committeeName: committee.name,
        kind: appointment.kind,
        title: appointment.title,
        termId: appointment.termId,
        editionId: appointment.editionId,
        roleLabel: macroeventRole.label,
        coDirector: appointment.coDirector,
      })
      .from(appointment)
      .leftJoin(macroeventRole, eq(macroeventRole.code, appointment.roleCode))
      .leftJoin(committee, eq(committee.id, appointment.committeeId))
      .where(inArray(appointment.personId, ids)),
  ]);
  const editions = await editionLabelsFor(appointments.map((item) => item.editionId));
  const termCodes = new Map(terms.map((term) => [term.id, term.code]));
  const held = appointments.map((item) => ({
    ...item,
    termCode: termCodes.get(item.termId) ?? "",
    editionLabel: editions.get(item.editionId ?? "") ?? null,
  }));
  const years = new Map<number, AlumniEntry[]>();
  for (const row of people) {
    const toTermCode = termCodes.get(row.lastTermId ?? "") ?? null;
    const year = exitYear(row.endedAt, toTermCode, timeZone);
    const own = held.filter((item) => item.personId === row.id);
    const entry: AlumniEntry = {
      personId: row.id,
      fullName: row.fullName?.trim() ?? "",
      photoAssetId: row.photoAllowed ? row.photoAssetId : null,
      committees: committeeLines(committees.filter((item) => item.personId === row.id)),
      appointments: own.map((item) => ({
        kind: item.kind,
        title: item.title,
        roleLabel: item.roleLabel,
        editionLabel: item.editionLabel,
        coDirector: item.coDirector,
        termCode: item.termCode,
      })),
      roleHistory: own.map((item) => appointmentHistoryEntry(item)),
      fromTermCode: termCodes.get(row.firstTermId) ?? null,
      toTermCode,
    };
    years.set(year, [...(years.get(year) ?? []), entry]);
  }
  return [...years.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, entries]) => ({ year, entries }));
}
