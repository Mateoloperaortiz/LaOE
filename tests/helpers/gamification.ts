import { setConfigAs } from "@/modules/system";
import { seedChallenge, seedQuestion } from "../factories";

/** Enciende retos, insignias y boosters, que nacen apagados, a nombre de esa persona. */
export async function enableGamification(personId: string): Promise<void> {
  await setConfigAs({ personId, ip: null }, "gamification.enabled", true);
}

/** Trivia publicada con una pregunta de dos opciones; la correcta es la 0. */
export async function seedTrivia(
  termId: string,
  overrides: Parameters<typeof seedChallenge>[1] = {},
): Promise<string> {
  const challengeId = await seedChallenge(termId, overrides);
  await seedQuestion(challengeId);
  return challengeId;
}
