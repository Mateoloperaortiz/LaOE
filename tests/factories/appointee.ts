import { seedAppointment, seedMember } from "./index";

/** Un miembro activo con ese cargo de la junta o de GH en el término; devuelve su id. */
export async function seedAppointee(
  email: string,
  termId: string,
  kind: Parameters<typeof seedAppointment>[2],
): Promise<string> {
  const personId = await seedMember(email);
  await seedAppointment(personId, termId, kind);
  return personId;
}
