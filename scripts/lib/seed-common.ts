import { and, asc, eq } from "drizzle-orm";
import type { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { scoreRecompute } from "@/domain-events/participation";
import { event, eventEdition } from "@/modules/events/schema";
import { checkIn, pointEntry } from "@/modules/participation/schema";
import { membership, person } from "@/modules/people/schema";

// Lo que comparten las semillas sintéticas: a quién nombran y cómo se acredita una asistencia.

export type Db = ReturnType<typeof getDb>;

export const DAY = 24 * 60 * 60_000;
export const ADMIN_EMAIL = "oe.demo.admin@eafit.edu.co";

export const demoEmail = (n: number) => `oe.demo.${String(n).padStart(2, "0")}@eafit.edu.co`;

export async function personByEmail(db: Db, email: string) {
  const [who] = await db
    .select({
      id: person.id,
      email: person.email,
      firstName: person.firstName,
      lastName: person.lastName,
    })
    .from(person)
    .where(eq(person.email, email))
    .limit(1);
  return who ?? null;
}

export async function requireSeedAdmin(db: Db): Promise<string> {
  const admin = await personByEmail(db, ADMIN_EMAIL);
  if (!admin) throw new Error("falta el admin sintético");
  return admin.id;
}

export function activeMembers(db: Db) {
  return db
    .select({ id: person.id, email: person.email })
    .from(membership)
    .innerJoin(person, eq(person.id, membership.personId))
    .where(and(eq(person.source, "SEED"), eq(membership.status, "ACTIVE")))
    .orderBy(asc(person.email));
}

/** La edición «prueba» de Días EAFIT. */
export async function demoEditionId(db: Db): Promise<string | null> {
  const [edition] = await db
    .select({ id: eventEdition.id })
    .from(eventEdition)
    .innerJoin(event, eq(event.id, eventEdition.eventId))
    .where(and(eq(event.slug, "dias-eafit"), eq(eventEdition.slug, "prueba")))
    .limit(1);
  return edition?.id ?? null;
}

interface Attendance {
  personId: string;
  source: "HOST" | "SELF_QR";
  at: Date;
}

/** Asistencias aprobadas con su crédito a una ocasión cerrada, y el recálculo del puntaje. */
export async function seedAttendance(
  db: Db,
  closed: { id: string; title: string; points: number },
  termId: string,
  attendances: Attendance[],
): Promise<void> {
  for (const { personId, source, at } of attendances) {
    const [row] = await db
      .insert(checkIn)
      .values({ occasionId: closed.id, personId, status: "APPROVED", source, at, createdAt: at })
      .onConflictDoNothing({ target: [checkIn.occasionId, checkIn.personId] })
      .returning({ id: checkIn.id });
    if (!row) continue;
    await db.insert(pointEntry).values({
      personId,
      termId,
      checkInId: row.id,
      kind: "CHECKIN",
      points: closed.points,
      reason: closed.title,
      createdAt: at,
    });
  }
  await enqueueEvent(
    db,
    eventOf(scoreRecompute, { occasionId: closed.id }, { dedupeKey: `score:${closed.id}` }),
  );
}
