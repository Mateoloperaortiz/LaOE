import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor, Tx } from "@/db/tx";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { membership, membershipTerm } from "../schema";
import { leftOnProbation, type SavedConditionReader, savedCondition } from "./leave-condition";
import { suspendedUntil } from "./sanction-pure";
import { liveSanctions, sanctionStateFor } from "./sanctions";
import { lockMembershipCycle } from "./wallet-member";

/**
 * Prueba en cualquier comité o suspensión vigente: sin beneficios ni avales (Regl. art. 74). También
 * quien está en licencia con la prueba guardada al salir (ADR-123); la licencia sola no bloquea.
 *
 * No toma ningún candado: quien decide con ella dentro de un comando llega con el consultivo del ciclo
 * de membresía. `readSavedCondition` es con qué se lee la condición guardada (ADR-127).
 */
export async function blockedBenefits(
  personIds: string[],
  termId: string,
  now = new Date(),
  exec: Executor = getDb(),
  readSavedCondition: SavedConditionReader = savedCondition,
): Promise<Set<string>> {
  if (personIds.length === 0) return new Set();
  const day = todayKey(now);
  // Una tras otra y no `Promise.all`: `exec` puede ser una transacción, que es una sola conexión.
  const probations = await exec
    .select({ personId: membershipTerm.personId })
    .from(membershipTerm)
    .where(
      and(
        inArray(membershipTerm.personId, personIds),
        eq(membershipTerm.termId, termId),
        eq(membershipTerm.probation, true),
      ),
    );
  const sanctions = await liveSanctions(day, personIds, exec);
  const onLeave = await exec
    .select()
    .from(membership)
    .where(and(inArray(membership.personId, personIds), eq(membership.status, "ON_LEAVE")));
  const blocked = new Set(probations.map((row) => row.personId));
  for (const [personId, items] of sanctions) {
    if (suspendedUntil(items, day)) blocked.add(personId);
  }
  for (const row of onLeave) {
    if (await leftOnProbation(exec, row, readSavedCondition)) blocked.add(row.personId);
  }
  return blocked;
}

/**
 * La puerta del reconocimiento y del aval. Toma el consultivo del ciclo de membresía antes de leer: sin
 * él, el regreso de una licencia en prueba que confirme entre una lectura y otra la deja «no
 * bloqueada». Quien llama llega sin ninguna fila de esa persona tomada.
 */
export async function assertBenefitsAvailable(
  tx: Tx,
  personId: string,
  termId: string,
  now = new Date(),
): Promise<void> {
  await lockMembershipCycle(tx, personId);
  if ((await blockedBenefits([personId], termId, now, tx)).has(personId)) {
    throw new DomainError(t("T-2331"), "personId");
  }
}

/**
 * La puerta del aval de evento (ADR-195). El aval es del comité y la prueba de quien lo pide no lo
 * impide; sí una suspensión vigente, porque la mesa asume sus funciones (Regl. art. 59.3).
 */
export async function assertNotSuspended(
  tx: Tx,
  personId: string,
  now = new Date(),
): Promise<void> {
  await lockMembershipCycle(tx, personId);
  if ((await sanctionStateFor(personId, now, tx)).suspendedUntil) {
    throw new DomainError(t("T-5089"), "personId");
  }
}
