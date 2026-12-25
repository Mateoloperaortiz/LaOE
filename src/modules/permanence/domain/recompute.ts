import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { permanenceRecompute } from "@/domain-events/permanence";

/** Encola el recálculo de una persona en un término; los pedidos repetidos comparten clave. */
export function recomputePerson(ctx: CommandContext, termId: string, personId: string) {
  return ctx.emit(
    eventOf(
      permanenceRecompute,
      { termId, personId },
      { dedupeKey: `permanence:${termId}:${personId}` },
    ),
  );
}
