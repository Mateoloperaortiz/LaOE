import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { advisoryLock } from "@/db/locks";
import { requireFound, requireRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand, type Tx } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { sha256Hex } from "@/shared/lib/sha256";
import {
  inventoryIncident,
  inventoryItem,
  inventoryMovement,
  inventoryReservation,
  inventoryReservationLine,
  inventoryReservationUnit,
  inventoryUnit,
} from "../schema";
import { assertNotAnonymized, idInput, lockManager, lockOperator } from "./access";
import { outstanding } from "./availability-pure";
import { type Item, lockItem, lockItems } from "./catalog";
import { assertCollector, lockReservation, reservationLines } from "./reservations";
import { allocationsFor, unitsStillOut } from "./stock";

const checkoutSchema = z.object({
  reservationId: idInput,
  requestId: z.string().min(8).max(160),
  collectorId: idInput,
  barcodes: z.array(z.string().min(1).max(160)).min(1).max(10000),
});
const returnSchema = z.object({
  reservationId: idInput,
  requestId: z.string().min(8).max(160),
  note: z.string().trim().max(2000).optional(),
  lines: z
    .array(
      z.object({
        lineId: idInput,
        quantity: z.number().int().min(1).max(10000),
        damagedQuantity: z.number().int().min(0).max(10000).default(0),
        unitIds: z.array(idInput).max(10000).default([]),
        damagedUnitIds: z.array(idInput).max(10000).default([]),
      }),
    )
    .min(1)
    .max(100),
});
const writeOffSchema = z.object({
  requestId: z.string().min(8).max(160),
  reservationId: idInput,
  lineId: idInput,
  quantity: z.number().int().min(1).max(10000),
  unitIds: z.array(idInput).max(10000).default([]),
  reason: z.string().trim().min(5).max(2000),
});

type Movement = {
  requestId: string;
  reservationId: string;
  kind: "CHECKOUT" | "RETURN" | "LOSS";
  fingerprint: string;
  actorId: string;
};

const fingerprintOf = (facts: unknown) => sha256Hex(JSON.stringify(facts));

const sorted = (ids: string[]) => [...ids].sort();

const isDistinct = (ids: string[], count: number) =>
  ids.length === count && new Set(ids).size === count;

/** `true` si es el reenvío del mismo movimiento; la misma clave con otro contenido se rechaza. */
async function alreadyRecorded(ctx: CommandContext, movement: Movement): Promise<boolean> {
  await advisoryLock(ctx.tx, `inventory-movement:${movement.requestId}`);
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

async function closeIfReturned(tx: Tx, reservationId: string): Promise<void> {
  const lines = await reservationLines(tx, reservationId);
  if (lines.every((line) => outstanding(line.quantity, line.returned, line.lost) === 0))
    await tx
      .update(inventoryReservation)
      .set({ status: "RETURNED" })
      .where(eq(inventoryReservation.id, reservationId));
}

type Line = typeof inventoryReservationLine.$inferSelect;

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

export function checkoutAs(actor: Actor, raw: z.input<typeof checkoutSchema>): Promise<void> {
  return runCommand(actor, async (ctx) => {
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
    const reservation = requireFound(await lockReservation(ctx.tx, input.reservationId));
    const now = new Date();
    if (
      reservation.status !== "CONFIRMED" ||
      reservation.startsAt > now ||
      reservation.endsAt <= now
    )
      throw new DomainError(t("T-4207"));
    const collectorName = await assertCollector(ctx.tx, input.collectorId, reservation, {
      requireUid: true,
    });
    const lines = await reservationLines(ctx.tx, reservation.id);
    const items = await lockItems(
      ctx.tx,
      lines.map((line) => line.itemId),
    );
    const expected: string[] = [];
    for (const line of lines) {
      const item = requireFound(items.find((row) => row.id === line.itemId));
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
  });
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

export function returnAs(actor: Actor, raw: z.input<typeof returnSchema>): Promise<void> {
  return runCommand(actor, async (ctx) => {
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
    const reservation = requireFound(await lockReservation(ctx.tx, input.reservationId));
    if (reservation.status !== "OUT") throw new DomainError(t("T-4207"));
    if (new Set(input.lines.map((line) => line.lineId)).size !== input.lines.length)
      throw new DomainError(t("T-4202"));
    const lines = await reservationLines(ctx.tx, reservation.id);
    const items = await lockItems(
      ctx.tx,
      lines.map((line) => line.itemId),
    );
    for (const returned of input.lines) {
      const line = requireFound(lines.find((row) => row.id === returned.lineId));
      const item = requireFound(items.find((row) => row.id === line.itemId));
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
    await closeIfReturned(ctx.tx, reservation.id);
    await recordMovement(ctx, movement, { lines: input.lines });
  });
}

export function writeOffAs(actor: Actor, raw: z.input<typeof writeOffSchema>): Promise<void> {
  return runCommand(actor, async (ctx) => {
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
    if (reservation?.status !== "OUT") throw new DomainError(t("T-4207"));
    const line = await requireRow(
      ctx.tx
        .select()
        .from(inventoryReservationLine)
        .where(
          and(
            eq(inventoryReservationLine.id, input.lineId),
            eq(inventoryReservationLine.reservationId, reservation.id),
          ),
        ),
    );
    const item = await lockItem(ctx.tx, line.itemId);
    if (input.quantity > outstanding(line.quantity, line.returned, line.lost))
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
    await closeIfReturned(ctx.tx, reservation.id);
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
  });
}
