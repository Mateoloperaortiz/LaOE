import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { inventoryRange } from "./inventory-range";
import { parseSource } from "./source-param";

/** El pedido de un espacio como llega del formulario, de la web o de la app. */
export function spaceRequest(read: (name: string) => string) {
  const range = inventoryRange(read("startsAt"), read("endsAt"));
  if (!range) throw new DomainError(t("T-4201"));
  const source = parseSource(read("source"));
  if (!source) throw new DomainError(t("T-260"));
  return {
    id: read("id"),
    spaceId: read("space"),
    ...source,
    startsAt: range.start,
    endsAt: range.end,
    purpose: read("purpose"),
  };
}
