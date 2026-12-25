import { getDb } from "@/db/client";
import type { Tx } from "@/db/tx";
import { lockPersonAnonymization } from "@/modules/people";

/**
 * Corre `deliver` solo si la persona no fue anonimizada (ADR-116, ADR-119); si no, responde `null`. La
 * retiene con candado compartido: una anonimización que llegue mientras tanto espera, y su limpieza
 * encuentra el registro ya escrito y se lo lleva. Quien escriba el `message` va por la `tx` que recibe,
 * para no pedir una segunda conexión del pool (ADR-120).
 */
export async function unlessAnonymized<Delivered>(
  personId: string,
  deliver: (tx: Tx) => Promise<Delivered>,
): Promise<Delivered | null> {
  return getDb().transaction(async (tx) => {
    const who = await lockPersonAnonymization(tx, personId);
    if (!who || who.anonymized) {
      return null;
    }
    return deliver(tx);
  });
}
