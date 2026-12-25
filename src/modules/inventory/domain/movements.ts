import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { CommandContext, Tx } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  inventoryIncident,
  inventoryItem,
  inventoryMovement,
  inventoryReservation,
  inventoryReservationLine,
  inventoryReservationUnit,
  inventoryUnit,
} from "../schema";
import { assertNotAnonymized, lockManager, lockOperator } from "./access";
import { outstanding } from "./availability-pure";
import { lockItems } from "./catalog";
import { allocationsFor, unitsStillOut } from "./reads";
import { assertCollector, lockReservation, reservationLines } from "./reservations";

const checkoutSchema = z.object({
  reservationId: z.string().min(1).max(160),
  requestId: z.string().min(8).max(160),
  collectorId: z.string().min(1).max(160),
  barcodes: z.array(z.string().min(1).max(160)).min(1).max(10000),
});
export type CheckoutInput = z.input<typeof checkoutSchema>;
const returnSchema = z.object({
  reservationId: z.string().min(1).max(160),
  requestId: z.string().min(8).max(160),
  note: z.string().trim().max(2000).optional(),
  lines: z
    .array(
      z.object({
        lineId: z.string().min(1).max(160),
        quantity: z.number().int().min(1).max(10000),
        damagedQuantity: z.number().int().min(0).max(10000).default(0),
        unitIds: z.array(z.string().min(1).max(160)).max(10000).default([]),
        damagedUnitIds: z.array(z.string().min(1).max(160)).max(10000).default([]),
      }),
    )
    .min(1)
    .max(100),
});
export type ReturnInput = z.input<typeof returnSchema>;
const writeOffSchema = z.object({
  requestId: z.string().min(8).max(160),
  reservationId: z.string().min(1).max(160),
  lineId: z.string().min(1).max(160),
  quantity: z.number().int().min(1).max(10000),
  unitIds: z.array(z.string().min(1).max(160)).max(10000).default([]),
  reason: z.string().trim().min(5).max(2000),
});
export type WriteOffInput = z.input<typeof writeOffSchema>;

type Movement = {
  requestId: string;
  reservationId: string;
  kind: "CHECKOUT" | "RETURN" | "LOSS";
  fingerprint: string;
  actorId: string;
};

const fingerprintOf = (facts: unknown) =>
  createHash("sha256").update(JSON.stringify(facts)).digest("hex");

const sorted = (ids: string[]) => [...ids].sort();

const isDistinct = (ids: string[], count: number) =>
  ids.length === count && new Set(ids).size === count;

/** `true` si es el reenvío del mismo movimiento; la misma clave con otro contenido se rechaza. */
async function alreadyRecorded(ctx: CommandContext, movement: Movement): Promise<boolean> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`inventory-movement:${movement.requestId}`}, 0))`,
  );
  const [existing] = await ctx.tx
    .select()
    .from(inventoryMovement)
    .where(eq(inventoryMovement.requestId, movement.requestId));
  if (!existing) return false;
  if (
    existing.reservationId !== movement.reservationId ||
    existing.kind !== movement.kind ||
    existing.fingerprint !== movement.fingerprint ||
    existing.actorId !== movement.actorId
  )
    throw new DomainError(t("T-4210"));
  return true;
}

async function recordMovement(ctx: CommandContext, movement: Movement, details: unknown) {
  await ctx.tx.insert(inventoryMovement).values(movement);
  await ctx.audit({
    action: `inventory.${movement.kind.toLowerCase()}`,
    entityType: "inventory_reservation",
    entityId: movement.reservationId,
    after: { requestId: movement.requestId, details },
  });
}

/** Cierra unas unidades de la línea que siguen afuera, devueltas o perdidas; deben estar todas. */
async function closeUnits(
  tx: Tx,
  lineId: string,
  unitIds: string[],
  outcome: "returnedAt" | "lostAt",
): Promise<void> {
  const assignments = await tx
    .select()
    .from(inventoryReservationUnit)
    .where(
      and(
        eq(inventoryReservationUnit.lineId, lineId),
        inArray(inventoryReservationUnit.unitId, unitIds),
        isNull(inventoryReservationUnit.returnedAt),
        isNull(inventoryReservationUnit.lostAt),
      ),
    );
  if (assignments.length !== unitIds.length) throw new DomainError(t("T-4211"));
  await tx
    .update(inventoryReservationUnit)
    .set({ [outcome]: new Date() })
    .where(
      inArray(
        inventoryReservationUnit.id,
        assignments.map((row) => row.id),
      ),
    );
}

async function closeIfReturned(ctx: CommandContext, reservationId: string): Promise<void> {
  const lines = await reservationLines(ctx.tx, reservationId);
  if (lines.every((line) => outstanding(line.quantity, line.returned, line.lost) === 0))
    await ctx.tx
      .update(inventoryReservation)
      .set({ status: "RETURNED" })
      .where(eq(inventoryReservation.id, reservationId));
}

type Line = typeof inventoryReservationLine.$inferSelect;
type Item = typeof inventoryItem.$inferSelect;

/** Los códigos que hay que leer para entregar la línea, si el material sigue estando de verdad. */
async function barcodesToDeliver(tx: Tx, line: Line, item: Item): Promise<string[]> {
  const out = (await allocationsFor(item.id, tx)).filter((row) => row.status === "OUT");
  const physicallyOut = out.reduce((total, row) => total + row.quantity, 0);
  if (item.total - item.quarantined - physicallyOut < line.quantity)
    throw new DomainError(t("T-4203"));
  if (item.mode !== "UNIT") return [item.barcode];
  const assignments = await tx
    .select({ unit: inventoryUnit })
    .from(inventoryReservationUnit)
    .innerJoin(inventoryUnit, eq(inventoryUnit.id, inventoryReservationUnit.unitId))
    .where(eq(inventoryReservationUnit.lineId, line.id));
  if (
    assignments.length !== line.quantity ||
    assignments.some(({ unit }) => unit.state !== "AVAILABLE")
  )
    throw new DomainError(t("T-4203"));
  const busy = await unitsStillOut(
    out.map((row) => row.id),
    tx,
  );
  if (assignments.some(({ unit }) => busy.has(unit.id))) throw new DomainError(t("T-4203"));
  return assignments.map(({ unit }) => unit.barcode);
}

export async function checkout(ctx: CommandContext, raw: CheckoutInput): Promise<void> {
  const input = checkoutSchema.parse(raw);
  const actorId = await lockOperator(ctx, [input.collectorId]);
  const facts = { collectorId: input.collectorId, barcodes: sorted(input.barcodes) };
  const movement: Movement = {
    requestId: input.requestId,
    reservationId: input.reservationId,
    kind: "CHECKOUT",
    fingerprint: fingerprintOf(facts),
    actorId,
  };
  if (await alreadyRecorded(ctx, movement)) return;
  const reservation = await lockReservation(ctx.tx, input.reservationId);
  if (!reservation) throw new DomainError(t("T-032"));
  const now = new Date();
  if (reservation.status !== "CONFIRMED" || reservation.startsAt > now || reservation.endsAt <= now)
    throw new DomainError(t("T-4207"));
  const collectorName = await assertCollector(ctx.tx, input.collectorId, reservation, true);
  const lines = await reservationLines(ctx.tx, reservation.id);
  const items = await lockItems(
    ctx.tx,
    lines.map((line) => line.itemId),
  );
  const expected: string[] = [];
  for (const line of lines) {
    const item = items.find((row) => row.id === line.itemId);
    if (!item) throw new DomainError(t("T-032"));
    expected.push(...(await barcodesToDeliver(ctx.tx, line, item)));
  }
  if (
    !isDistinct(input.barcodes, expected.length) ||
    expected.some((barcode) => !input.barcodes.includes(barcode))
  )
    throw new DomainError(t("T-4211"));
  await ctx.tx
    .update(inventoryReservation)
    .set({ status: "OUT", checkedOutAt: now, collectorId: input.collectorId, collectorName })
    .where(eq(inventoryReservation.id, reservation.id));
  await recordMovement(ctx, movement, facts);
}

type ReturnedLine = z.output<typeof returnSchema>["lines"][number];

function assertReturnedUnits({ quantity, damagedQuantity, unitIds, damagedUnitIds }: ReturnedLine) {
  if (
    !isDistinct(unitIds, quantity) ||
    !isDistinct(damagedUnitIds, damagedQuantity) ||
    damagedUnitIds.some((id) => !unitIds.includes(id))
  )
    throw new DomainError(t("T-4211"));
}

/** Recibe una línea: cierra sus unidades y deja en revisión lo que volvió dañado. */
async function returnLine(
  tx: Tx,
  line: Line,
  item: Item,
  returned: ReturnedLine,
  note = "",
): Promise<void> {
  if (
    returned.quantity > outstanding(line.quantity, line.returned, line.lost) ||
    returned.damagedQuantity > returned.quantity
  )
    throw new DomainError(t("T-4202"));
  if (returned.damagedQuantity && note.length < 5) throw new DomainError(t("T-4209"));
  if (item.mode === "UNIT") {
    assertReturnedUnits(returned);
    await closeUnits(tx, line.id, returned.unitIds, "returnedAt");
    if (returned.damagedUnitIds.length)
      await tx
        .update(inventoryUnit)
        .set({ state: "QUARANTINED" })
        .where(inArray(inventoryUnit.id, returned.damagedUnitIds));
  } else if (returned.unitIds.length || returned.damagedUnitIds.length)
    throw new DomainError(t("T-4202"));
  await tx
    .update(inventoryReservationLine)
    .set({ returned: line.returned + returned.quantity })
    .where(eq(inventoryReservationLine.id, line.id));
  if (returned.damagedQuantity)
    await tx
      .update(inventoryItem)
      .set({ quarantined: item.quarantined + returned.damagedQuantity })
      .where(eq(inventoryItem.id, item.id));
}

export async function returnItems(ctx: CommandContext, raw: ReturnInput): Promise<void> {
  const input = returnSchema.parse(raw);
  const actorId = await lockOperator(ctx);
  const movement: Movement = {
    requestId: input.requestId,
    reservationId: input.reservationId,
    kind: "RETURN",
    fingerprint: fingerprintOf({
      note: input.note ?? "",
      lines: input.lines
        .map((line) => ({
          ...line,
          unitIds: sorted(line.unitIds),
          damagedUnitIds: sorted(line.damagedUnitIds),
        }))
        .sort((a, b) => a.lineId.localeCompare(b.lineId)),
    }),
    actorId,
  };
  if (await alreadyRecorded(ctx, movement)) return;
  const reservation = await lockReservation(ctx.tx, input.reservationId);
  if (!reservation) throw new DomainError(t("T-032"));
  if (reservation.status !== "OUT") throw new DomainError(t("T-4207"));
  if (new Set(input.lines.map((line) => line.lineId)).size !== input.lines.length)
    throw new DomainError(t("T-4202"));
  const lines = await reservationLines(ctx.tx, reservation.id);
  const items = await lockItems(
    ctx.tx,
    lines.map((line) => line.itemId),
  );
  for (const returned of input.lines) {
    const line = lines.find((row) => row.id === returned.lineId);
    if (!line) throw new DomainError(t("T-032"));
    const item = items.find((row) => row.id === line.itemId);
    if (!item) throw new DomainError(t("T-032"));
    await returnLine(ctx.tx, line, item, returned, input.note);
  }
  if (input.note) {
    await assertNotAnonymized(ctx.tx, reservation.collectorId);
    await ctx.tx.insert(inventoryIncident).values({
      reservationId: reservation.id,
      personId: reservation.collectorId,
      note: input.note,
      createdById: actorId,
    });
  }
  await closeIfReturned(ctx, reservation.id);
  await recordMovement(ctx, movement, { lines: input.lines });
}

export async function writeOff(ctx: CommandContext, raw: WriteOffInput): Promise<void> {
  const input = writeOffSchema.parse(raw);
  const actorId = await lockManager(ctx);
  const movement: Movement = {
    requestId: input.requestId,
    reservationId: input.reservationId,
    kind: "LOSS",
    fingerprint: fingerprintOf({ ...input, unitIds: sorted(input.unitIds) }),
    actorId,
  };
  if (await alreadyRecorded(ctx, movement)) return;
  const reservation = await lockReservation(ctx.tx, input.reservationId);
  if (!reservation || reservation.status !== "OUT") throw new DomainError(t("T-4207"));
  const [line] = await ctx.tx
    .select()
    .from(inventoryReservationLine)
    .where(
      and(
        eq(inventoryReservationLine.id, input.lineId),
        eq(inventoryReservationLine.reservationId, reservation.id),
      ),
    );
  if (!line) throw new DomainError(t("T-032"));
  const [item] = await lockItems(ctx.tx, [line.itemId]);
  if (!item || input.quantity > outstanding(line.quantity, line.returned, line.lost))
    throw new DomainError(t("T-4202"));
  if (item.mode === "UNIT") {
    if (!isDistinct(input.unitIds, input.quantity)) throw new DomainError(t("T-4211"));
    await closeUnits(ctx.tx, line.id, input.unitIds, "lostAt");
    await ctx.tx
      .update(inventoryUnit)
      .set({ state: "LOST" })
      .where(inArray(inventoryUnit.id, input.unitIds));
  } else if (input.unitIds.length) throw new DomainError(t("T-4202"));
  await ctx.tx
    .update(inventoryItem)
    .set({ total: item.total - input.quantity })
    .where(eq(inventoryItem.id, item.id));
  await ctx.tx
    .update(inventoryReservationLine)
    .set({ lost: line.lost + input.quantity })
    .where(eq(inventoryReservationLine.id, line.id));
  await closeIfReturned(ctx, reservation.id);
  await recordMovement(ctx, movement, {
    lineId: line.id,
    quantity: input.quantity,
    unitIds: input.unitIds,
  });
  await ctx.audit({
    action: "inventory.loss-recorded",
    entityType: "inventory_reservation",
    entityId: reservation.id,
    after: input,
  });
}
