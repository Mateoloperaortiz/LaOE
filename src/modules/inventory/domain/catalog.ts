import { createId } from "@paralleldrive/cuid2";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { CommandContext, Tx } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { inventoryItem, inventoryUnit } from "../schema";
import { lockManager } from "./access";
import { FOREVER, peakReserved } from "./availability-pure";
import { allocationsFor, busyUnitIds } from "./reads";
import { INVENTORY_MODES } from "./types";

const fields = z.object({
  name: z.string().trim().min(2).max(160),
  location: z.string().trim().min(1).max(160),
  box: z.string().trim().min(1).max(160),
});
const createSchema = fields.extend({
  mode: z.enum(INVENTORY_MODES),
  total: z.number().int().min(1).max(10000),
});
export type CreateItemInput = z.input<typeof createSchema>;
const updateSchema = fields.extend({ itemId: z.string().min(1).max(160), active: z.boolean() });
export type UpdateItemInput = z.input<typeof updateSchema>;
const adjustSchema = z.object({
  itemId: z.string().min(1).max(160),
  delta: z.number().int().min(-10000).max(10000),
  reason: z.string().trim().min(5).max(1000),
  releaseQuarantine: z.number().int().min(0).max(10000).default(0),
  unitIds: z.array(z.string().min(1).max(160)).max(10000).default([]),
});
export type AdjustStockInput = z.input<typeof adjustSchema>;

export type Item = typeof inventoryItem.$inferSelect;

export async function lockItem(tx: Tx, id: string): Promise<Item> {
  const [item] = await tx
    .select()
    .from(inventoryItem)
    .where(eq(inventoryItem.id, id))
    .for("update");
  if (!item) throw new DomainError(t("T-032"));
  return item;
}

/** Bloquea los materiales de a uno y siempre en el mismo orden, para que dos comandos no se traben. */
export async function lockItems(tx: Tx, ids: string[]): Promise<Item[]> {
  const items = [];
  for (const id of [...new Set(ids)].sort()) items.push(await lockItem(tx, id));
  return items;
}

async function addUnits(ctx: CommandContext, itemId: string, quantity: number): Promise<void> {
  if (quantity)
    await ctx.tx.insert(inventoryUnit).values(
      Array.from({ length: quantity }, () => ({
        itemId,
        barcode: `OE-U-${createId().toUpperCase()}`,
      })),
    );
}

export async function createItem(
  ctx: CommandContext,
  raw: CreateItemInput,
): Promise<{ id: string }> {
  const input = createSchema.parse(raw);
  await lockManager(ctx);
  const code = `OE-I-${createId().toUpperCase()}`;
  const [item] = await ctx.tx
    .insert(inventoryItem)
    .values({ ...input, code, barcode: code })
    .returning();
  if (!item) throw new Error("No se pudo crear el implemento");
  if (input.mode === "UNIT") await addUnits(ctx, item.id, input.total);
  await ctx.audit({
    action: "inventory.item-created",
    entityType: "inventory_item",
    entityId: item.id,
    after: input,
  });
  return { id: item.id };
}

export async function updateItem(ctx: CommandContext, raw: UpdateItemInput): Promise<void> {
  const input = updateSchema.parse(raw);
  await lockManager(ctx);
  const item = await lockItem(ctx.tx, input.itemId);
  const after = {
    name: input.name,
    location: input.location,
    box: input.box,
    active: input.active ? 1 : 0,
  };
  await ctx.tx.update(inventoryItem).set(after).where(eq(inventoryItem.id, item.id));
  await ctx.audit({
    action: "inventory.item-updated",
    entityType: "inventory_item",
    entityId: item.id,
    before: item,
    after,
  });
}

/** Da de baja las unidades elegidas o las devuelve al servicio; un ajuste no hace las dos cosas. */
async function adjustUnits(
  tx: Tx,
  itemId: string,
  { delta, releaseQuarantine, unitIds }: z.output<typeof adjustSchema>,
  now: Date,
): Promise<void> {
  const removing = delta < 0;
  if (removing && releaseQuarantine) throw new DomainError(t("T-4202"));
  if (delta > 0 && unitIds.length) throw new DomainError(t("T-4202"));
  if (unitIds.length !== (removing ? -delta : releaseQuarantine))
    throw new DomainError(t("T-4202"));
  if (!unitIds.length) return;
  const units = await tx
    .select()
    .from(inventoryUnit)
    .where(and(eq(inventoryUnit.itemId, itemId), inArray(inventoryUnit.id, unitIds)));
  const busy = await busyUnitIds(itemId, now, FOREVER, tx);
  const from = removing ? "AVAILABLE" : "QUARANTINED";
  if (
    units.length !== unitIds.length ||
    units.some((unit) => unit.state !== from || (removing && busy.has(unit.id)))
  )
    throw new DomainError(t("T-4203"));
  await tx
    .update(inventoryUnit)
    .set({ state: removing ? "LOST" : "AVAILABLE" })
    .where(inArray(inventoryUnit.id, unitIds));
}

export async function adjustStock(ctx: CommandContext, raw: AdjustStockInput): Promise<void> {
  const input = adjustSchema.parse(raw);
  await lockManager(ctx);
  const item = await lockItem(ctx.tx, input.itemId);
  const total = item.total + input.delta;
  const quarantined = item.quarantined - input.releaseQuarantine;
  if (
    total < 0 ||
    quarantined < 0 ||
    total < quarantined ||
    new Set(input.unitIds).size !== input.unitIds.length
  )
    throw new DomainError(t("T-4202"));
  const now = new Date();
  const allocations = await allocationsFor(item.id, ctx.tx, now);
  if (peakReserved(allocations, now, FOREVER) > total - quarantined)
    throw new DomainError(t("T-4203"));
  if (item.mode === "UNIT") {
    await adjustUnits(ctx.tx, item.id, input, now);
    if (input.delta > 0) await addUnits(ctx, item.id, input.delta);
  } else if (input.unitIds.length) throw new DomainError(t("T-4202"));
  await ctx.tx
    .update(inventoryItem)
    .set({ total, quarantined })
    .where(eq(inventoryItem.id, item.id));
  await ctx.audit({
    action: "inventory.stock-adjusted",
    entityType: "inventory_item",
    entityId: item.id,
    before: { total: item.total, quarantined: item.quarantined },
    after: { total, quarantined, reason: input.reason, unitIds: input.unitIds },
  });
}
