import type { Delivery, DeliveryItem } from "../../../../src/shared/lib/mobile-delivery";

type Line = {
  lineId: string;
  quantity: number;
  damagedQuantity: number;
  unitIds: string[];
  damagedUnitIds: string[];
};
export type Movement =
  | {
      kind: "checkout";
      reservationId: string;
      requestId: string;
      collectorId: string;
      barcodes: string[];
    }
  | { kind: "return"; reservationId: string; requestId: string; note: string; lines: Line[] };
export type Draft = {
  requestId: string;
  scans: string[];
  damaged: string[];
  quantities: Record<string, number>;
  damagedQuantities: Record<string, number>;
  note: string;
  pending: Movement | null;
};
export function emptyDraft(requestId: string): Draft {
  return {
    requestId,
    scans: [],
    damaged: [],
    quantities: {},
    damagedQuantities: {},
    note: "",
    pending: null,
  };
}
const isTexts = (v: unknown) => Array.isArray(v) && v.every((item) => typeof item === "string");
const isAmounts = (v: unknown) =>
  !!v && typeof v === "object" && Object.values(v).every((n) => Number.isFinite(n));
const isPendingOf = (requestId: string, pending: Draft["pending"] | undefined) =>
  pending === null ||
  (!!pending && pending.requestId === requestId && ["checkout", "return"].includes(pending.kind));

export function readDraft(value: unknown): Draft | null {
  if (!value || typeof value !== "object") return null;
  const draft = value as Partial<Draft>;
  const valid =
    typeof draft.requestId === "string" &&
    isTexts(draft.scans) &&
    isTexts(draft.damaged) &&
    isAmounts(draft.quantities) &&
    isAmounts(draft.damagedQuantities) &&
    typeof draft.note === "string" &&
    isPendingOf(draft.requestId, draft.pending);
  return valid ? (draft as Draft) : null;
}
/** Con un material por cantidad, una etiqueta sirve para devolver solo una parte. */
function returnedAmounts(item: DeliveryItem, draft: Draft) {
  if (item.unitId) return { amount: 1, damaged: Number(draft.damaged.includes(item.code)) };
  return {
    amount: draft.quantities[item.lineId] ?? item.quantity,
    damaged: draft.damagedQuantities[item.lineId] ?? 0,
  };
}
export function review(draft: Draft, delivery: Delivery) {
  const codes = new Set(draft.scans);
  const items = delivery.items.filter((item) => item.quantity > 0);
  const scanned = items.filter((item) => codes.has(item.code));
  const count = scanned.length;
  const returns =
    delivery.status === "OUT"
      ? scanned.map((item) => ({ ...returnedAmounts(item, draft), lent: item.quantity }))
      : [];
  const partial = count < items.length || returns.some((r) => r.amount < r.lent);
  const invalid = returns.some(
    (r) => r.amount < 1 || r.amount > r.lent || r.damaged < 0 || r.damaged > r.amount,
  );
  const unexplained = returns.some((r) => r.damaged > 0) && draft.note.trim().length < 5;
  const error = invalid ? "T-4202" : unexplained ? "T-4209" : "";
  return {
    items,
    count,
    partial,
    error,
    ready: count > 0 && !error && (delivery.status === "OUT" || !partial),
  };
}
export function buildMovement(draft: Draft, delivery: Delivery): Movement {
  const common = { requestId: draft.requestId, reservationId: delivery.id };
  if (delivery.status === "CONFIRMED")
    return {
      ...common,
      kind: "checkout",
      collectorId: delivery.collectorId,
      barcodes: [...new Set(draft.scans)],
    };
  const lines = new Map<string, Line>();
  const byCode = new Map(
    delivery.items.filter((item) => item.quantity > 0).map((item) => [item.code, item]),
  );
  for (const code of new Set(draft.scans)) {
    const item = byCode.get(code);
    if (!item) continue;
    let line = lines.get(item.lineId);
    if (!line) {
      line = {
        lineId: item.lineId,
        quantity: 0,
        damagedQuantity: 0,
        unitIds: [],
        damagedUnitIds: [],
      };
      lines.set(item.lineId, line);
    }
    const { amount, damaged } = returnedAmounts(item, draft);
    if (item.unitId) {
      line.unitIds.push(item.unitId);
      line.quantity++;
      if (damaged) {
        line.damagedUnitIds.push(item.unitId);
        line.damagedQuantity++;
      }
    } else {
      line.quantity = amount;
      line.damagedQuantity = damaged;
    }
  }
  return { ...common, kind: "return", note: draft.note.trim(), lines: [...lines.values()] };
}
