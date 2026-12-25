import { asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getPeopleByIds } from "@/modules/people";
import {
  competition,
  competitionBase,
  competitionStaff,
  competitionSupport,
  competitionTeam,
  competitionTeamCaptain,
} from "../schema";

export interface CaptainRow {
  teamId: string;
  position: number;
  name: string;
  phone: string | null;
}

/** Los capitanes con su celular: solo para la operación, nunca para la vitrina. */
export async function listCaptains(competitionId: string): Promise<CaptainRow[]> {
  return getDb()
    .select({
      teamId: competitionTeamCaptain.teamId,
      position: competitionTeamCaptain.position,
      name: competitionTeamCaptain.name,
      phone: competitionTeamCaptain.phone,
    })
    .from(competitionTeamCaptain)
    .innerJoin(competitionTeam, eq(competitionTeam.id, competitionTeamCaptain.teamId))
    .where(eq(competitionTeam.competitionId, competitionId))
    .orderBy(asc(competitionTeam.number), asc(competitionTeamCaptain.position));
}

/** Solo los nombres de los capitanes, para la vitrina: el celular no se lee. */
export async function listCaptainNames(
  competitionId: string,
): Promise<Array<Omit<CaptainRow, "phone">>> {
  return getDb()
    .select({
      teamId: competitionTeamCaptain.teamId,
      position: competitionTeamCaptain.position,
      name: competitionTeamCaptain.name,
    })
    .from(competitionTeamCaptain)
    .innerJoin(competitionTeam, eq(competitionTeam.id, competitionTeamCaptain.teamId))
    .where(eq(competitionTeam.competitionId, competitionId))
    .orderBy(asc(competitionTeam.number), asc(competitionTeamCaptain.position));
}

export interface StaffRow {
  id: string;
  personId: string;
  fullName: string;
  role: (typeof competitionStaff.$inferSelect)["role"];
  baseId: string | null;
}

async function withFullNames<Row extends { personId: string }>(rows: Row[]) {
  const people = await getPeopleByIds(rows.map((row) => row.personId));
  return rows.map((row) => ({ ...row, fullName: people.get(row.personId)?.fullName ?? "" }));
}

export async function listStaff(competitionId: string): Promise<StaffRow[]> {
  const rows = await getDb()
    .select({
      id: competitionStaff.id,
      personId: competitionStaff.personId,
      role: competitionStaff.role,
      baseId: competitionStaff.baseId,
    })
    .from(competitionStaff)
    .where(eq(competitionStaff.competitionId, competitionId))
    .orderBy(asc(competitionStaff.createdAt));
  return withFullNames(rows);
}

export interface SupportRow {
  id: string;
  baseId: string;
  personId: string;
  fullName: string;
  role: (typeof competitionSupport.$inferSelect)["role"];
}

/** El apoyo de las bases: calificador, veedores y VAR (ADR-101). */
export async function listSupport(competitionId: string): Promise<SupportRow[]> {
  const rows = await getDb()
    .select({
      id: competitionSupport.id,
      baseId: competitionSupport.baseId,
      personId: competitionSupport.personId,
      role: competitionSupport.role,
    })
    .from(competitionSupport)
    .where(eq(competitionSupport.competitionId, competitionId))
    .orderBy(asc(competitionSupport.createdAt));
  return withFullNames(rows);
}

/** Para «Mis datos»: dónde está asignada una persona, como personal o como apoyo de una base
 *  (ADR-089, consecuencias; ADR-101). */
export async function listStaffFor(personId: string) {
  const db = getDb();
  const [staff, support] = await Promise.all([
    db
      .select({
        competition: competition.name,
        role: competitionStaff.role,
        base: competitionBase.name,
        createdAt: competitionStaff.createdAt,
      })
      .from(competitionStaff)
      .innerJoin(competition, eq(competition.id, competitionStaff.competitionId))
      .leftJoin(competitionBase, eq(competitionBase.id, competitionStaff.baseId))
      .where(eq(competitionStaff.personId, personId)),
    db
      .select({
        competition: competition.name,
        role: competitionSupport.role,
        base: competitionBase.name,
        createdAt: competitionSupport.createdAt,
      })
      .from(competitionSupport)
      .innerJoin(competition, eq(competition.id, competitionSupport.competitionId))
      .innerJoin(competitionBase, eq(competitionBase.id, competitionSupport.baseId))
      .where(eq(competitionSupport.personId, personId)),
  ]);
  return [...staff, ...support];
}

export type BaseCrew = Record<SupportRow["role"], string[]>;

/** El apoyo de unas bases, solo con nombres. Las bases salen de las filas de juez de quien mira: el
 *  apoyo nunca decide qué se ve. */
export async function baseCrew(baseIds: string[]): Promise<Map<string, BaseCrew>> {
  if (baseIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      baseId: competitionSupport.baseId,
      personId: competitionSupport.personId,
      role: competitionSupport.role,
    })
    .from(competitionSupport)
    .where(inArray(competitionSupport.baseId, baseIds))
    .orderBy(asc(competitionSupport.createdAt));
  const crew = new Map<string, BaseCrew>();
  for (const row of await withFullNames(rows)) {
    const entry = crew.get(row.baseId) ?? { GRADER: [], OVERSEER: [], VAR: [] };
    entry[row.role].push(row.fullName);
    crew.set(row.baseId, entry);
  }
  return crew;
}
