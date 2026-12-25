import { sql } from "drizzle-orm";
import type { Tx } from "@/db/tx";
import { lockOpenTermPoints } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

/**
 * Los rewards pertenecen a la persona, no al término. Un escritor de varias personas toma esta
 * barrera global antes del término y de cualquier fila/reward: así dos semestres todavía abiertos
 * tampoco invierten A → B y B → A. Los escritores de una persona conservan su paralelismo.
 */
export async function lockParticipationBatch(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('participation-batch', 0))`);
}

/** Serializa los premios de la persona: el cupo del día y su booster se deciden dentro de este candado. */
export async function lockPersonRewards(tx: Tx, personId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`reward:${personId}`}, 0))`);
}

/**
 * Toma el término compartido (ADR-041) y dice si sus puntos siguen abiertos: haberlos cerrado es un
 * dato de la respuesta, no un error, y el candado queda tomado igual.
 */
export async function lockTermIfOpen(tx: Tx, termId: string): Promise<boolean> {
  try {
    await lockOpenTermPoints(tx, termId);
    return true;
  } catch (error) {
    if (error instanceof DomainError && error.message === t("T-629")) {
      return false;
    }
    throw error;
  }
}
