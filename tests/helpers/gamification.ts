import { runCommand } from "@/db/tx";
import { creditGame } from "@/modules/participation/domain/ledger";
import { setConfigAs } from "@/modules/system";
import { lockOpenTermPoints } from "@/modules/terms";
import { seedChallenge, seedQuestion } from "../factories";

/** Enciende retos, insignias y boosters, que nacen apagados, a nombre de esa persona o del sistema. */
export async function enableGamification(personId: string | null = null): Promise<void> {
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

/** Acredita un juego como lo hace su comando: con el término abierto y retenido (ADR-006). */
export async function creditGameOf(input: Parameters<typeof creditGame>[1]): Promise<void> {
  await runCommand({ personId: input.personId, ip: null }, async (ctx) => {
    await lockOpenTermPoints(ctx.tx, input.termId);
    await creditGame(ctx, input);
  });
}
