import { eq, sql } from "drizzle-orm";
import { shortAdvisoryLock } from "@/db/locks";
import type { Executor, Tx } from "@/db/tx";
import { membership, person } from "../schema";
import type { MembershipStatus } from "./access-pure";

/** Estado vigente que identity y wallet usan sin conocer las tablas de people. */
export interface WalletMemberState {
  personId: string;
  status: MembershipStatus;
  walletEpoch: number;
  anonymizedAt: Date | null;
  /** Por qué y cuándo terminó: un egresado entra con su salida (ADR-184) y la baja depura lo de antes. */
  endReason: string | null;
  endedAt: Date | null;
}

export async function getWalletMemberState(
  exec: Executor,
  personId: string,
): Promise<WalletMemberState | null> {
  const [row] = await exec
    .select({
      personId: person.id,
      status: membership.status,
      walletEpoch: membership.walletEpoch,
      anonymizedAt: person.anonymizedAt,
      endReason: membership.endReason,
      endedAt: membership.endedAt,
    })
    .from(person)
    .innerJoin(membership, eq(membership.personId, person.id))
    .where(eq(person.id, personId))
    .limit(1);
  return row ?? null;
}

/** El prefijo de la clave del candado consultivo del ciclo de membresía: `wallet-member:<persona>`. */
const LOCK_PREFIX = "wallet-member:";

/**
 * El candado del ciclo de membresía de una persona (ADR-120): serializa todo lo que cambia su
 * membresía, sus comités, sus cargos, sus permisos, sus enlaces y sus credenciales. Se toma antes de
 * cualquier fila y solo en transacciones cortas: nunca cubre llamadas a Google. La clave no cambia de
 * nombre: dos versiones de la casa que conviven en un despliegue tomarían candados distintos (ADR-123).
 */
export async function lockMembershipCycle(
  tx: Tx,
  personId: string,
  options: { lockStatus?: boolean } = {},
): Promise<WalletMemberState | null> {
  await shortAdvisoryLock(tx, `${LOCK_PREFIX}${personId}`);
  if (options.lockStatus) {
    // Una transacción con foto fija debe reintentar si cambió el estado mientras esperaba.
    await tx
      .select({ id: membership.id })
      .from(membership)
      .where(eq(membership.personId, personId))
      .for("share");
  }
  return getWalletMemberState(tx, personId);
}

/**
 * El consultivo de varias personas, de menor a mayor `id`, y el estado de cada una con su candado ya
 * tomado (ADR-122). Todo el que retiene más de uno a la vez los toma en este orden, o PostgreSQL corta a
 * uno por interbloqueo.
 */
export async function lockMembershipCycles(
  tx: Tx,
  personIds: Iterable<string | null>,
): Promise<Map<string, WalletMemberState | null>> {
  const states = new Map<string, WalletMemberState | null>();
  for (const personId of [...new Set(personIds)].filter((id) => id !== null).sort()) {
    states.set(personId, await lockMembershipCycle(tx, personId));
  }
  return states;
}

/**
 * El mismo candado para quien llega con el correo y no con el `id` (el roster; ADR-120): resuelve a
 * la persona y toma su consultivo en una sola sentencia, sin tocar todavía su fila. Responde el
 * `id` cuyo candado quedó tomado, o `null` si nadie tiene ese correo. El correo pudo cambiar de
 * dueño mientras se esperaba: quien llama vuelve a leer la fila con el candado tomado.
 */
export async function lockMembershipCycleByEmail(tx: Tx, email: string): Promise<string | null> {
  const [row] = await tx
    .select({
      id: person.id,
      locked: sql`pg_advisory_xact_lock(hashtext(${LOCK_PREFIX}::text || ${person.id}))`,
    })
    .from(person)
    .where(eq(person.email, email));
  return row?.id ?? null;
}
