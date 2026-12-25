import { useEffect, useState } from "react";
import type { InventoryReservationView } from "@/modules/inventory";
import type { ReturnDraft } from "@/shared/lib/return-lines";

export type Reservation = Pick<InventoryReservationView, "id" | "collectorId" | "lines"> & {
  status: "CONFIRMED" | "OUT";
};
export type Place = { location: string; box: string };

/** Lo que se puede leer en esta reserva: cada unidad con su código, o el código del material. */
export type Candidate = {
  code: string;
  lineId: string;
  unitId: string | null;
  name: string;
  place: Place | null;
  quantity: number;
};

export type Draft = ReturnDraft & {
  requestId: string;
  scans: string[];
  note: string;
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

  const update: UpdateDraft = (change) =>
    setDraft((current) => {
      const next = change(current);
      storeDraft(key, next);
      return next;
    });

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
