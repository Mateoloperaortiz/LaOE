import type { Tx } from "@/db/tx";
import { lockMembershipCycle, participatesToday, type WalletMemberState } from "@/modules/people";
import { ForbiddenError } from "./errors";

/**
 * Toma el candado del ciclo de membresía y exige que la persona participe hoy. La baja y la
 * anonimización lo toman antes de confirmar, así que una credencial no nace de una membresía que ya
 * no es activa (ADR-116).
 */
export async function lockParticipant(tx: Tx, personId: string): Promise<WalletMemberState> {
  const state = await lockMembershipCycle(tx, personId);
  if (!participatesToday(state)) {
    throw new ForbiddenError();
  }
  return state;
}
