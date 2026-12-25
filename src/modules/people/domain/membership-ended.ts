import { type CommandContext, runCommand, SYSTEM_ACTOR, type Tx } from "@/db/tx";
import { membershipChanged } from "@/domain-events/people";
import { onEvent } from "@/jobs/registry";
import { lockMembershipCycle } from "./wallet-member";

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
