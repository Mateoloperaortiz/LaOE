import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { term } from "@/modules/terms/schema";
import { LOCAL_HOSTS } from "@/shared/lib/local-hosts";
import {
  seedCommitteeMembership,
  seedConfig,
  seedConsent,
  seedCredential,
  seedMembership,
  seedPermission,
  seedPerson,
  seedTerm,
} from "../factories";
import { TEST_POLICY_VERSION } from "../factories/policy-version";
import { E2E_TERM } from "./calendar";
import { alignSeedCalendar } from "./calendar-seed";
import { assertOwnedDatabase } from "./environment";
import {
  E2E_CLOSING_EMAIL,
  E2E_CLOSING_TERM,
  E2E_EMAIL,
  E2E_LEAVE_EMAIL,
  E2E_MEMBER_EMAIL,
  E2E_PASSWORD,
  E2E_PERMANENCE_TERM,
  homeCommittee,
} from "./identities";

/** Una persona sintética activa desde ese semestre. */
async function seedIdentity(
  email: string,
  firstName: string,
  termId: string,
  program: string | null = null,
): Promise<string> {
  const personId = await seedPerson(email, { firstName, lastName: "E2E", source: "E2E", program });
  await seedMembership(personId, termId);
  return personId;
}

/** Prepara las identidades sobre la base que el lanzador acaba de crear y sembrar (ADR-052). */
export default async function globalSetup(): Promise<void> {
  if (process.env.E2E_RUN !== "1")
    throw new Error("Usá npm run test:e2e para preparar una base aislada");
  assertOwnedDatabase(process.env.DATABASE_URL ?? "");
  // Las identidades y archivos sintéticos solo se siembran en servicios de loopback.
  for (const key of ["DATABASE_URL", "S3_ENDPOINT"]) {
    const hostname = new URL(process.env[key] ?? "http://sin-configurar.invalid").hostname;
    if (!LOCAL_HOSTS.has(hostname)) {
      throw new Error(`La suite E2E necesita ${key} local; no puede usar un servicio remoto`);
    }
  }
  // El seed compartido conserva sus ejemplos históricos. Solo la base E2E adapta sus dos
  // términos al calendario vigente, preservando IDs y relaciones de las fixtures.
  await alignSeedCalendar(new Date());
  await seedConfig("privacy.policyVersion", TEST_POLICY_VERSION);
  // Instalación preparada: cada escenario que lanza rachas lo hace por el comando o la UI reales.
  await seedConfig("gamification.enabled", false);
  await seedConfig("gamification.launch", { at: null });
  const termId = await seedTerm(E2E_TERM.code);
  const home = await homeCommittee();

  // ADMIN también entra a Mi OE en algunas suites (ADR-048): lleva su autorización.
  const adminId = await seedIdentity(E2E_EMAIL, "Prueba", termId);
  await seedPermission(adminId, "ADMIN");
  await seedConsent(adminId);
  await seedCredential(adminId, E2E_PASSWORD);

  // El segmento de la suite de campañas encuentra al miembro por su programa.
  const memberId = await seedIdentity(E2E_MEMBER_EMAIL, "Miembro", termId, "e2e-campana");
  await seedCommitteeMembership(memberId, home.id, termId);
  await seedConsent(memberId);
  await seedCredential(memberId, E2E_PASSWORD);

  const leaverId = await seedIdentity(E2E_LEAVE_EMAIL, "Licencia", termId);
  await seedCommitteeMembership(leaverId, home.id, termId);
  await seedConsent(leaverId);

  // El cierre de puntos (ADR-035) usa un término abierto y vacío; el de permanencia (ADR-036), uno
  // con los puntos ya cerrados y una persona que entró en él.
  await seedTerm(E2E_CLOSING_TERM);
  const permanenceTermId = await seedTerm(E2E_PERMANENCE_TERM);
  await getDb()
    .update(term)
    .set({ pointsClosedAt: new Date() })
    .where(eq(term.id, permanenceTermId));
  const disposableId = await seedIdentity(E2E_CLOSING_EMAIL, "Cierre", permanenceTermId);
  await seedCommitteeMembership(disposableId, home.id, permanenceTermId, "MIEMBRO", {
    joinedAt: new Date("2019-01-20T12:00:00Z"),
  });
  await closeDb();
}
