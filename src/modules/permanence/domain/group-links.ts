import type { CommandContext } from "@/db/tx";
import { getEventRef, getMacroeventEdition } from "@/modules/events";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { isMacroeventGroup } from "./params";

/** Resuelve la identidad del macroevento incluso si el formulario solo recibió su edición. */
export async function resolveGroupEvent(
  ctx: CommandContext,
  input: { kind: string; eventId?: string | undefined; editionId?: string | undefined },
): Promise<string | undefined> {
  if (!isMacroeventGroup(input.kind)) return input.eventId;
  const edition = input.editionId ? await getMacroeventEdition(input.editionId, ctx.tx) : null;
  if (input.editionId && !edition) throw new DomainError(t("T-2353"));
  if (edition && input.eventId && input.eventId !== edition.eventId)
    throw new DomainError(t("T-2353"));
  const eventId = edition?.eventId ?? input.eventId;
  if (eventId && !(await getEventRef(eventId, ctx.tx))) throw new DomainError(t("T-2353"));
  return eventId;
}
