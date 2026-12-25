import { z } from "zod";
import { INVENTORY_SOURCE_KINDS } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { inventoryRange } from "./inventory-range";

/** El pedido de un espacio como llega del formulario, de la web o de la app. */
export function spaceRequest(read: (name: string) => string) {
  const range = inventoryRange(read("startsAt"), read("endsAt"));
  if (!range) throw new DomainError(t("T-4201"));
  const [kind, sourceId = ""] = read("source").split(":");
  return {
    id: read("id"),
    spaceId: read("space"),
    sourceKind: z.enum(INVENTORY_SOURCE_KINDS).parse(kind),
    sourceId,
    startsAt: range.start,
    endsAt: range.end,
    purpose: read("purpose"),
  };
}
