import type { Delivery } from "../../../../src/shared/lib/mobile-delivery";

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
export function readDraft(value: unknown): Draft | null {
  if (!value || typeof value !== "object") return null;
  const d = value as Partial<Draft>;
  const list = (v: unknown) => Array.isArray(v) && v.every((item) => typeof item === "string");
  const amounts = (v: unknown) =>
    !!v && typeof v === "object" && Object.values(v).every((n) => Number.isFinite(n));
  if (
    typeof d.requestId !== "string" ||
    !list(d.scans) ||
    !list(d.damaged) ||
    !amounts(d.quantities) ||
    !amounts(d.damagedQuantities) ||
    typeof d.note !== "string"
  )
    return null;
  if (
    d.pending !== null &&
    (!d.pending ||
      d.pending.requestId !== d.requestId ||
      !["checkout", "return"].includes(d.pending.kind))
  )
    return null;
  return d as Draft;
}
/** A count-based material can be partly returned under one label. */
export function review(d: Draft, delivery: Delivery) {
  const codes = new Set(d.scans);
  const items = delivery.items.filter((item) => item.quantity > 0);
  let count = 0;
  let partial = false;
  let error = "";
  for (const item of items) {
    if (!codes.has(item.code)) {
      partial = true;
      continue;
    }
    count++;
    if (delivery.status !== "OUT") continue;
    const amount = item.unitId ? 1 : (d.quantities[item.lineId] ?? item.quantity);
    const damaged = item.unitId
      ? Number(d.damaged.includes(item.code))
      : (d.damagedQuantities[item.lineId] ?? 0);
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
