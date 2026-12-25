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
  const d = value as Partial<Draft>;
  const valid =
    typeof d.requestId === "string" &&
    isTexts(d.scans) &&
    isTexts(d.damaged) &&
    isAmounts(d.quantities) &&
    isAmounts(d.damagedQuantities) &&
    typeof d.note === "string" &&
    isPendingOf(d.requestId, d.pending);
  return valid ? (d as Draft) : null;
}
/** Con un material por cantidad, una etiqueta sirve para devolver solo una parte. */
function returned(item: DeliveryItem, d: Draft) {
  if (item.unitId) return { amount: 1, damaged: Number(d.damaged.includes(item.code)) };
  return {
    amount: d.quantities[item.lineId] ?? item.quantity,
    damaged: d.damagedQuantities[item.lineId] ?? 0,
  };
}
export function review(d: Draft, delivery: Delivery) {
  const codes = new Set(d.scans);
  const items = delivery.items.filter((item) => item.quantity > 0);
  const scanned = items.filter((item) => codes.has(item.code));
  const count = scanned.length;
  let partial = count < items.length;
  let error = "";
  if (delivery.status === "OUT")
    for (const item of scanned) {
      const { amount, damaged } = returned(item, d);
      if (amount < item.quantity) partial = true;
      if (amount < 1 || amount > item.quantity || damaged < 0 || damaged > amount) error = "T-4202";
      else if (!error && damaged && d.note.trim().length < 5) error = "T-4209";
    }
  return {
    items,
    count,
    partial,
    error,
    ready: count > 0 && !error && (delivery.status === "OUT" || !partial),
  };
}
export function movement(d: Draft, r: Delivery): Movement {
  const common = { requestId: d.requestId, reservationId: r.id };
  if (r.status === "CONFIRMED")
    return {
      ...common,
      kind: "checkout",
      collectorId: r.collectorId,
      barcodes: [...new Set(d.scans)],
    };
  const lines = new Map<string, Line>();
  const byCode = new Map(
    r.items.filter((item) => item.quantity > 0).map((item) => [item.code, item]),
  );
  for (const code of new Set(d.scans)) {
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
    if (item.unitId) {
      line.unitIds.push(item.unitId);
      line.quantity++;
      if (d.damaged.includes(code)) {
        line.damagedUnitIds.push(item.unitId);
        line.damagedQuantity++;
      }
    } else {
      line.quantity = d.quantities[item.lineId] ?? item.quantity;
      line.damagedQuantity = d.damagedQuantities[item.lineId] ?? 0;
    }
  }
  return { ...common, kind: "return", note: d.note.trim(), lines: [...lines.values()] };
}
