import { seedMembership, seedPerson, seedTerm } from "../factories";

/** Una persona con membresía en un 2026-2 de fechas fijas: de su estado depende que pueda ingresar. */
export async function seedAccount(
  email: string,
  status: "ACTIVE" | "HONORARY" | "ON_LEAVE" | "INACTIVE" = "ACTIVE",
  firstName?: string,
): Promise<string> {
  const termId = await seedTerm("2026-2", { startsOn: "2026-07-13", endsOn: "2026-12-05" });
  const personId = await seedPerson(email, {
    ...(firstName ? { firstName } : {}),
    // Quien salió queda exalumno, como lo deja la baja.
    ...(status === "INACTIVE" ? { stage: "ALUMNI" } : {}),
  });
  await seedMembership(personId, termId, status);
  return personId;
}
