import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { permanenceRecompute } from "@/domain-events/permanence";

/** El recálculo de una persona o, sin ella, de todo el término; los pedidos repetidos comparten clave. */
export function recomputeEvent(termId: string, personId: string | null = null) {
  return eventOf(permanenceRecompute, personId ? { termId, personId } : { termId }, {
    dedupeKey: `permanence:${termId}:${personId ?? "*"}`,
  });
}

/** Encola el recálculo con la transacción del comando. */
export function requestRecompute(ctx: CommandContext, termId: string, personId?: string) {
  return ctx.emit(recomputeEvent(termId, personId));
}
