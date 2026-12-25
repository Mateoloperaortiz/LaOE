import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { permanenceRecompute } from "@/domain-events/permanence";

/** Sin persona, recalcula todo el término; los pedidos repetidos comparten clave. */
export function recomputeEvent(termId: string, personId: string | null = null) {
  return eventOf(permanenceRecompute, personId ? { termId, personId } : { termId }, {
    dedupeKey: `permanence:${termId}:${personId ?? "*"}`,
  });
}

export function requestRecompute(ctx: CommandContext, termId: string, personId?: string) {
  return ctx.emit(recomputeEvent(termId, personId));
}
