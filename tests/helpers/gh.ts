import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, SYSTEM_ACTOR } from "@/db/tx";
import {
  anonymizePersonAs,
  recordSanctionAs,
  requestDeletionAs,
  setProbationAs,
} from "@/modules/people";
import { appointment, person } from "@/modules/people/schema";
import { getCurrentTerm } from "@/modules/terms";
import { todayKey } from "@/shared/lib/dates";
import { seedAppointment, seedMember, seedTerm } from "../factories";

// Quien decide por la VP de Gestión Humana (ADR-196): registra, avala y anula sanciones, que ADMIN ya
// no toca. Las pruebas que antes sancionaban como ADMIN sancionan como ella. Es idempotente: una sola
// persona por base, con su cargo en el término vigente.

export const GH_EMAIL = "vp.gh.pruebas@eafit.edu.co";

export async function ghActor(): Promise<{ personId: string; ip: null }> {
  // El cargo es del término vigente: si la prueba todavía no lo sembró, se siembra (es idempotente).
  await seedTerm();
  const term = await getCurrentTerm();
  if (!term) throw new Error("ghActor: sin término vigente nadie decide por la VP de GH");
  const [existing] = await getDb()
    .select({ id: person.id })
    .from(person)
    .where(eq(person.email, GH_EMAIL));
  const personId =
    existing?.id ??
    (await seedMember(GH_EMAIL, { firstName: "Vicepresidencia", lastName: "de Gestión Humana" }));
  const [current] = await getDb()
    .select({ id: appointment.id })
    .from(appointment)
    .where(
      and(
        eq(appointment.personId, personId),
        eq(appointment.termId, term.id),
        eq(appointment.kind, "VP_GH"),
      ),
    );
  if (!current) await seedAppointment(personId, term.id, "VP_GH");
  return { personId, ip: null };
}

/** GH suspende diez días a una persona: queda con los derechos suspendidos desde hoy. */
export function suspendMember(gh: Actor, personId: string, termId: string): Promise<unknown> {
  return recordSanctionAs(
    gh,
    personId,
    {
      termId,
      kind: "SUSPENSION",
      cause: "Uso indebido de la oficina, con descargos",
      occurredOn: todayKey(),
      suspendedUntil: todayKey(new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)),
    },
    { by: "GH" },
  );
}

/** GH deja a una persona en periodo de prueba en ese semestre. */
export function putOnProbation(gh: Actor, personId: string, termId: string): Promise<unknown> {
  return setProbationAs(gh, personId, termId, {
    probation: true,
    reason: "Bajo desempeño el semestre pasado",
  });
}

/** Una persona pide que borren sus datos y se la anonimiza; firma el sistema si no se dice quién. */
export async function anonymize(personId: string, by: Actor = SYSTEM_ACTOR): Promise<void> {
  await requestDeletionAs({ personId, ip: null });
  await anonymizePersonAs(by, personId);
}
