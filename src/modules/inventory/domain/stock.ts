import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor, Tx } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  type inventoryItem,
  inventoryReservation,
  inventoryReservationLine,
  inventoryReservationUnit,
  inventoryUnit,
} from "../schema";
import { allocationOf, overlaps, type Period, peakReserved } from "./availability-pure";
import { readCatalog } from "./reads";
import { LIVE_RESERVATION_STATUSES } from "./types";

// Las existencias: lo que se ofrece en una franja y lo que se acepta al reservar, ajustar o entregar.

export async function allocationsFor(itemId: string, exec: Executor, now = new Date()) {
  const rows = await exec
    .select({ reservation: inventoryReservation, line: inventoryReservationLine })
    .from(inventoryReservationLine)
    .innerJoin(
      inventoryReservation,
      eq(inventoryReservation.id, inventoryReservationLine.reservationId),
    )
    .where(
      and(
        eq(inventoryReservationLine.itemId, itemId),
        inArray(inventoryReservation.status, LIVE_RESERVATION_STATUSES),
      ),
    );
  return rows.map(({ reservation, line }) => allocationOf(line, reservation, now));
}

/** Las unidades de esas líneas que nadie ha devuelto ni se dieron por perdidas. */
export async function unitsStillOut(lineIds: string[], exec: Executor): Promise<Set<string>> {
  if (!lineIds.length) return new Set();
  const rows = await exec
    .select({ unitId: inventoryReservationUnit.unitId })
    .from(inventoryReservationUnit)
    .where(
      and(
        inArray(inventoryReservationUnit.lineId, lineIds),
        isNull(inventoryReservationUnit.returnedAt),
        isNull(inventoryReservationUnit.lostAt),
      ),
    );
  return new Set(rows.map((row) => row.unitId));
}

export async function busyUnitIds(
  itemId: string,
  startsAt: Date,
  endsAt: Date,
  exec: Executor,
): Promise<Set<string>> {
  const busy = (await allocationsFor(itemId, exec)).filter((row) =>
    overlaps(row, { startsAt, endsAt }),
  );
  return unitsStillOut(
    busy.map((row) => row.id),
    exec,
  );
}

export async function getAvailability(input: { startsAt: string; endsAt: string }) {
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    startsAt >= endsAt
  )
    throw new DomainError(t("T-4201"));
  const db = getDb();
  const catalog = await readCatalog();
  return Promise.all(
    catalog.map(async (item) => {
      const rows = await allocationsFor(item.id, db);
      const busy =
        item.mode === "UNIT" ? await busyUnitIds(item.id, startsAt, endsAt, db) : new Set<string>();
      const available =
        item.mode === "UNIT"
          ? item.units.filter((unit) => unit.state === "AVAILABLE" && !busy.has(unit.id)).length
          : Math.max(0, item.total - item.quarantined - peakReserved(rows, startsAt, endsAt));
      return { ...item, available: item.active ? available : 0 };
    }),
  );
}

/** Comprueba que el material alcance en la franja y elige sus unidades, si se llevan por unidad. */
export async function pickUnits(
  tx: Tx,
  item: typeof inventoryItem.$inferSelect,
  quantity: number,
  { startsAt, endsAt }: Period,
): Promise<string[]> {
  const allocations = await allocationsFor(item.id, tx);
  if (peakReserved(allocations, startsAt, endsAt) + quantity > item.total - item.quarantined)
    throw new DomainError(t("T-4203"));
  if (item.mode !== "UNIT") return [];
  const busy = await busyUnitIds(item.id, startsAt, endsAt, tx);
  const units = await tx
    .select()
    .from(inventoryUnit)
    .where(and(eq(inventoryUnit.itemId, item.id), eq(inventoryUnit.state, "AVAILABLE")));
  const free = units.filter((unit) => !busy.has(unit.id)).slice(0, quantity);
  if (free.length !== quantity) throw new DomainError(t("T-4203"));
  return free.map((unit) => unit.id);
}
