import type { getCarnetMetadata } from "@/modules/identity";
import { isStalePass, type listPassesFor } from "@/modules/wallet";

/** Lo que se avisa de los pases guardados: el de Apple que quedó viejo y el de Google sin emitir. */
export function passState(
  passes: Awaited<ReturnType<typeof listPassesFor>>,
  credential: Awaited<ReturnType<typeof getCarnetMetadata>>,
  termId: string | null,
) {
  const apple = passes.find((pass) => pass.platform === "APPLE");
  const google = passes.find((pass) => pass.platform === "GOOGLE");
  return {
    staleAppleSince:
      apple?.lastIssuedAt && isStalePass(apple, credential, termId) ? apple.lastIssuedAt : null,
    googlePending:
      google && !google.revokedAt && (!google.issuedAt || isStalePass(google, credential, termId)),
  };
}
