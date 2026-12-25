import { and, asc, eq, isNull, notLike } from "drizzle-orm";
import { getDb } from "@/db/client";
import { committee, committeeMembership, person } from "@/modules/people/schema";
import { workGroup } from "@/modules/permanence/schema";
import { term } from "@/modules/terms/schema";
import { seedCommitteeRole } from "../factories";
import { E2E_TERM } from "./calendar";

// Identidades sintéticas de la E2E, nunca personas reales; las siembra `global-setup.ts`.
export const E2E_EMAIL = "prueba.e2e@eafit.edu.co";
/** Segunda identidad: un miembro activo sin permisos, para Mi OE (ADR-034). */
export const E2E_MEMBER_EMAIL = "prueba.miembro@eafit.edu.co";
/** Contraseña de las dos identidades sintéticas (ADR-051): la suite entra sin pedir códigos. */
export const E2E_PASSWORD = "trapecio verde 41";
/** El código de un solo uso que el entorno de la E2E deja fijo. */
export const E2E_CODE = process.env.OTP_FIXED_CODE ?? "123456";
/** Término viejo de pruebas para el cierre de puntos (ADR-035). */
export const E2E_CLOSING_TERM = "2019-2";
/** Término viejo para el cierre de permanencia (ADR-036): puntos cerrados, permanencia abierta y vacía. */
export const E2E_PERMANENCE_TERM = "2019-1";
/** Persona desechable que sale de la OE en el cierre de permanencia. */
export const E2E_CLOSING_EMAIL = "e2e-cierre@eafit.edu.co";
/** Miembro desechable que pide una licencia desde Mi OE; activo en el término actual. */
export const E2E_LEAVE_EMAIL = "e2e-licencia@eafit.edu.co";

export async function termByCode(code: string) {
  const [row] = await getDb().select().from(term).where(eq(term.code, code));
  if (!row) throw new Error(`Falta el semestre sintético ${code}`);
  return row;
}

/** El semestre vigente de la base E2E. */
export const currentTerm = () => termByCode(E2E_TERM.code);

export async function personByEmail(email: string) {
  const [row] = await getDb().select().from(person).where(eq(person.email, email));
  if (!row) throw new Error(`Falta la persona sintética ${email}`);
  return row;
}

/** Quien entra con la sesión `admin.json`. */
export const adminPerson = () => personByEmail(E2E_EMAIL);

/** Quien entra con la sesión `member.json`: un miembro sin permisos. */
export const memberPerson = () => personByEmail(E2E_MEMBER_EMAIL);

export async function memberIds() {
  return { termId: (await currentTerm()).id, memberId: (await memberPerson()).id };
}

/** El comité donde la preparación ubicó al miembro de pruebas: el primero activo por nombre. */
export async function homeCommittee() {
  const [row] = await getDb()
    .select()
    .from(committee)
    .where(and(eq(committee.status, "ACTIVE"), notLike(committee.slug, "e2e-%")))
    .orderBy(asc(committee.name))
    .limit(1);
  if (!row) throw new Error("Falta el comité sintético");
  return row;
}

/** Le da al miembro de pruebas un cargo en su comité base. */
export async function seedHomeRole(roleCode: string, coDirector = false) {
  const { termId, memberId } = await memberIds();
  const home = await homeCommittee();
  const [seat] = await getDb()
    .select({ id: committeeMembership.id })
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.personId, memberId),
        eq(committeeMembership.committeeId, home.id),
        eq(committeeMembership.termId, termId),
        isNull(committeeMembership.leftAt),
      ),
    );
  if (!seat) throw new Error("El miembro de pruebas no está en su comité base");
  await seedCommitteeRole(seat.id, roleCode, coDirector);
  return { termId, memberId, home };
}

/** Un comité de trabajo del semestre vigente (CAP, CML, ATHLETIC…); los crea la semilla. */
export async function workCommitteeId(code: string): Promise<string> {
  const { id: termId } = await currentTerm();
  const [row] = await getDb()
    .select({ id: workGroup.id })
    .from(workGroup)
    .where(and(eq(workGroup.termId, termId), eq(workGroup.code, code)));
  if (!row) throw new Error(`Falta el comité de trabajo ${code} del semestre`);
  return row.id;
}
