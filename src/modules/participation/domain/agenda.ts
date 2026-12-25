import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listTermRoster } from "@/modules/people";
import { occasion } from "../schema";
import type { OccasionRow } from "./occasion-reads";

interface PersonAgendaContext {
  personId: string;
  termId: string;
  /** Entró en este término: ve también las ocasiones solo para nuevos. */
  isNew: boolean;
}

/**
 * La agenda del ICS personal (ADR-038): ocasiones abiertas o cerradas del término que son generales
 * (sin comité) o de los comités vivos de la persona; las de solo nuevos, únicamente si es nueva.
 */
export async function listAgendaForPerson(context: PersonAgendaContext): Promise<OccasionRow[]> {
  const roster = await listTermRoster(context.termId, [context.personId]);
  const committees = new Set(
    roster.filter((row) => row.leftAt === null).map((row) => row.committeeId),
  );
  const rows = await getDb()
    .select()
    .from(occasion)
    .where(and(eq(occasion.termId, context.termId), inArray(occasion.status, ["OPEN", "CLOSED"])))
    .orderBy(asc(occasion.startsAt));
  return rows.filter(
    (row) =>
      (!row.committeeId || committees.has(row.committeeId)) &&
      (!row.newMembersOnly || context.isNew),
  );
}
