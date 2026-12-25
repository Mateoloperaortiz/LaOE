import { useCallback, useEffect, useState } from "react";
import type { checkoutAction, returnAction } from "../actions";

type Unit = { id: string; barcode: string };
export type Line = {
  id: string;
  itemId: string;
  itemName: string;
  barcode: string;
  mode: "UNIT" | "QUANTITY";
  quantity: number;
  outstanding: number;
  units: Unit[];
};
export type Reservation = {
  id: string;
  status: "CONFIRMED" | "OUT";
  collectorId: string;
  lines: Line[];
};
export type Place = { location: string; box: string };
export type CheckoutInput = Parameters<typeof checkoutAction>[0];
export type ReturnInput = Parameters<typeof returnAction>[0];

/** Lo que se puede leer en esta reserva: cada unidad con su código, o el código del material. */
export type Candidate = {
  code: string;
  lineId: string;
  unitId: string | null;
  name: string;
  place: Place | null;
  quantity: number;
};

export type Draft = {
  requestId: string;
  scans: string[];
  damaged: string[];
  note: string;
  quantities: Record<string, number>;
  damagedQuantities: Record<string, number>;
  /** Se pidió confirmar y no llegó al servidor: se reintenta con la misma clave. */
  pending: boolean;
};
export type UpdateDraft = (change: (current: Draft) => Draft) => void;

const emptyDraft = (): Draft => ({
  requestId: crypto.randomUUID(),
  scans: [],
  damaged: [],
  note: "",
  quantities: {},
  damagedQuantities: {},
  pending: false,
});

function readDraft(key: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function storeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Sin almacenamiento la consola sigue funcionando; solo no sobrevive a una recarga.
  }
}

/** El borrador de la consola, que también vive en el teléfono hasta que el servidor confirma. */
export function useDraft(key: string) {
  const [draft, setDraft] = useState(emptyDraft);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const saved = readDraft(key);
    if (saved && (saved.scans.length > 0 || saved.pending)) {
      setDraft(saved);
      setRestored(true);
    }
  }, [key]);

  const update: UpdateDraft = useCallback(
    (change) =>
      setDraft((current) => {
        const next = change(current);
        storeDraft(key, next);
        return next;
      }),
    [key],
  );

  function clear() {
    storeDraft(key, null);
    setDraft(emptyDraft());
    setRestored(false);
  }

  return { draft, restored, update, clear };
}

export function candidatesOf(reservation: Reservation, places: Record<string, Place>): Candidate[] {
  return reservation.lines.flatMap<Candidate>((line) => {
    const common = { lineId: line.id, name: line.itemName, place: places[line.itemId] ?? null };
    return line.mode === "UNIT"
      ? line.units.map((unit) => ({ ...common, code: unit.barcode, unitId: unit.id, quantity: 1 }))
      : [
          {
            ...common,
            code: line.barcode,
            unitId: null,
            quantity: reservation.status === "OUT" ? line.outstanding : line.quantity,
          },
        ];
  });
}

/** Las líneas de una devolución: solo las que tienen algún código leído. */
export function returnLinesOf(
  reservation: Reservation,
  candidates: Candidate[],
  draft: Draft,
): ReturnInput["lines"] {
  return reservation.lines.flatMap((line) => {
    const selected = candidates.filter(
      (entry) => entry.lineId === line.id && draft.scans.includes(entry.code),
    );
    if (selected.length === 0) return [];
    if (line.mode === "QUANTITY") {
      return [
        {
          lineId: line.id,
          quantity: draft.quantities[line.id] ?? line.outstanding,
          damagedQuantity: draft.damagedQuantities[line.id] ?? 0,
          unitIds: [],
          damagedUnitIds: [],
        },
      ];
    }
    const unitIds = selected.flatMap((entry) => entry.unitId ?? []);
    const damagedUnitIds = selected.flatMap((entry) =>
      entry.unitId && draft.damaged.includes(entry.code) ? entry.unitId : [],
    );
    return [
      {
        lineId: line.id,
        quantity: unitIds.length,
        damagedQuantity: damagedUnitIds.length,
        unitIds,
        damagedUnitIds,
      },
    ];
  });
}
