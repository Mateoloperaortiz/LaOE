import { eq, sql } from "drizzle-orm";
import { type CommandContext, type Executor, runCommand, SYSTEM_ACTOR, type Tx } from "@/db/tx";
import { membershipChanged } from "@/domain-events/people";
import { onEvent } from "@/jobs/registry";
import { membership, person } from "../schema";
import type { MembershipStatus } from "./reads";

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
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${LOCK_PREFIX}${personId}`}))`);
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

/**
 * Corre `purge` solo si la baja de la persona sigue vigente (ADR-118): el poller puede entregar el
 * evento después de que volvió. Quien no tiene membresía no está adentro, y también se le borra.
 *
 * `purge` escribe con la transacción que recibe. Nada de lo que llame puede tomar este mismo candado
 * desde otra conexión, o se queda esperándose a sí mismo.
 */
export async function purgeIfMembershipEnded<Purged>(
  personId: string,
  purge: (ctx: CommandContext) => Promise<Purged>,
): Promise<Purged | null> {
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    const state = await lockMembershipCycle(ctx.tx, personId);
    if (state && state.status !== "INACTIVE") {
      return null;
    }
    return purge(ctx);
  });
}

/**
 * Lo que un módulo borra de la persona al salir de la OE (ADR-030). Una baja atrasada no se lleva lo
 * de quien ya volvió: va al registro con `kept`. Lo borrado va con `purged`.
 */
export function onMembershipEnded(
  purge: (tx: Tx, personId: string) => Promise<Record<string, unknown>>,
  messages: { kept: string; purged: string },
): void {
  onEvent(membershipChanged, async ({ personId, to }, { log }) => {
    if (to !== "INACTIVE") return;
    const purged = await purgeIfMembershipEnded(personId, ({ tx }) => purge(tx, personId));
    if (purged) log.info({ personId, ...purged }, messages.purged);
    else log.info({ personId }, messages.kept);
  });
}
