import type { DeliveryItem } from "./mobile-delivery";

export type ReturnDraft = {
  /** Códigos de las unidades que volvieron dañadas. */
  damaged: string[];
  /** Lo que vuelve de cada línea por cantidad, y cuánto de eso llegó dañado. */
  quantities: Record<string, number>;
  damagedQuantities: Record<string, number>;
};
export type ReturnLine = {
  lineId: string;
  quantity: number;
  damagedQuantity: number;
  unitIds: string[];
  damagedUnitIds: string[];
};
type ReturnItem = Pick<DeliveryItem, "code" | "lineId" | "unitId" | "quantity">;

/** Con un material por cantidad, una etiqueta sirve para devolver solo una parte. */
export function returnedAmounts(item: ReturnItem, draft: ReturnDraft) {
  if (item.unitId) return { amount: 1, damaged: Number(draft.damaged.includes(item.code)) };
  return {
    amount: draft.quantities[item.lineId] ?? item.quantity,
    damaged: draft.damagedQuantities[item.lineId] ?? 0,
  };
}

/** Las líneas de lo ya leído, en el orden en que llega: así queda en la auditoría. */
export function returnLines(scanned: ReturnItem[], draft: ReturnDraft): ReturnLine[] {
  const lines = new Map<string, ReturnLine>();
  for (const item of scanned) {
    const { amount, damaged } = returnedAmounts(item, draft);
    const { lineId, unitId } = item;
    const line = lines.get(lineId) ?? {
      lineId,
      quantity: 0,
      damagedQuantity: 0,
      unitIds: [],
      damagedUnitIds: [],
    };
    lines.set(lineId, line);
    line.quantity += amount;
    line.damagedQuantity += damaged;
    if (unitId) {
      line.unitIds.push(unitId);
      if (damaged) line.damagedUnitIds.push(unitId);
    }
  }
  return [...lines.values()];
}
