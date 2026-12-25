import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { getOrCreateCarnetCredential } from "@/modules/identity/domain/carnet-token";

/** El token vigente del carnet, creado si hace falta en su propia transacción. */
export async function getOrCreateCarnetToken(personId: string): Promise<string> {
  const { token } = await runCommand(SYSTEM_ACTOR, (ctx) =>
    getOrCreateCarnetCredential(ctx.tx, personId),
  );
  return token;
}
