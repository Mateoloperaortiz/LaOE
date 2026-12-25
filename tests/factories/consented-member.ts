import { seedConsent, seedMember } from "./index";

/** Un miembro activo que ya autorizó el tratamiento de sus datos: sin eso no llega a Mi OE (ADR-048). */
export async function seedMemberWithConsent(
  ...input: Parameters<typeof seedMember>
): Promise<string> {
  const personId = await seedMember(...input);
  await seedConsent(personId);
  return personId;
}
