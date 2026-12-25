import { seedMember } from "../factories";
import { adminActor } from "../factories/actor";
import { session } from "./current-actor";

/** Siembra a un miembro y le deja la sesión con permiso de ADMIN. Devuelve su id. */
export async function signInAdmin(email: string): Promise<string> {
  const personId = await seedMember(email);
  session.actor = adminActor(personId);
  return personId;
}
