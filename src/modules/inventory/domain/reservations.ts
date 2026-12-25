import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { CommandContext, Tx } from "@/db/tx";
import {
  canParticipate,
  getMembershipRef,
  getPersonRecord,
  isInInternalRoster,
  resolveLogisticsSource,
} from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  inventoryGrant,
  type inventoryItem,
  inventoryReservation,
  inventoryReservationLine,
  inventoryReservationUnit,
  inventoryUnit,
} from "../schema";
import { assertManager, getInventoryContext, grantedSource, lockActors } from "./access";
import { peakReserved } from "./availability-pure";
import { lockItems } from "./catalog";
import { checkLoanAllowance } from "./loan-approvals";
import { allocationsFor, busyUnitIds } from "./reads";
import { INVENTORY_SOURCE_KINDS } from "./types";

const sourceSchema = z.object({
  sourceKind: z.enum(INVENTORY_SOURCE_KINDS),
  sourceId: z.string().min(1).max(160),
});
const grantSchema = sourceSchema.extend({ enabled: z.boolean() });
export type ReservationGrantInput = z.input<typeof grantSchema>;
const reserveSchema = sourceSchema.extend({
  approvalId: z.cuid2(),
  requestKey: z.cuid2(),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  collectorId: z.string().min(1).max(160).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1).max(160),
        quantity: z.number().int().min(1).max(10000),
      }),
    )
    .min(1)
    .max(100),
});
export type ReserveInput = z.input<typeof reserveSchema>;
export type CancelReservationInput = { reservationId: string; reason?: string };
const cancelSchema = z.object({
  reservationId: z.string().min(1).max(160),
  reason: z.string().trim().max(1000).optional(),
});

/** Bloquea la reserva; cada comando decide qué responde cuando no existe. */
export async function lockReservation(tx: Tx, id: string) {
  const [reservation] = await tx
    .select()
    .from(inventoryReservation)
    .where(eq(inventoryReservation.id, id))
    .for("update");
  return reservation;
}

export function reservationLines(tx: Tx, reservationId: string) {
  return tx
    .select()
    .from(inventoryReservationLine)
    .where(eq(inventoryReservationLine.reservationId, reservationId));
}

function nameOf(person: NonNullable<Awaited<ReturnType<typeof getPersonRecord>>>): string {
  return person.fullName ?? `${person.firstName} ${person.lastName}`;
}

export async function assertCollector(
  tx: Tx,
  collectorId: string,
  sourceRef: { requesterId: string; committeeId: string | null; termId: string },
  requireUid: boolean,
): Promise<string> {
  const [member, person] = await Promise.all([
    getMembershipRef(collectorId, tx),
    getPersonRecord(collectorId, tx),
  ]);
  if (!person || !canParticipate(member?.status)) throw new DomainError(t("T-4204"));
  const { committeeId, termId, requesterId } = sourceRef;
  const allowed = committeeId
    ? await isInInternalRoster(tx, collectorId, { committeeId, termId })
    : collectorId === requesterId;
  if (!allowed) throw new DomainError(t("T-4204"));
  if (requireUid && !person.cardUid) throw new DomainError(t("T-4205"));
  return nameOf(person);
}

export async function setReservationGrant(
  ctx: CommandContext,
  raw: ReservationGrantInput,
): Promise<void> {
  const input = grantSchema.parse(raw);
  const ref = { kind: input.sourceKind, id: input.sourceId };
  const preliminary = await resolveLogisticsSource(ref, ctx.tx);
  const actorId = await lockActors(ctx.tx, ctx.actor, preliminary ? [preliminary.personId] : []);
  await assertManager(actorId, ctx.tx);
  const resolved = await resolveLogisticsSource(ref, ctx.tx);
  const [existing] = await ctx.tx
    .select()
    .from(inventoryGrant)
    .where(
      and(
        eq(inventoryGrant.sourceKind, input.sourceKind),
        eq(inventoryGrant.sourceId, input.sourceId),
      ),
    );
  if (!resolved?.live && input.enabled) throw new DomainError(t("T-4206"));
  if (!resolved && !existing) throw new DomainError(t("T-032"));
  if (existing) {
    await ctx.tx
      .update(inventoryGrant)
      .set({ revokedAt: input.enabled ? null : new Date(), grantedById: actorId })
      .where(eq(inventoryGrant.id, existing.id));
  } else if (resolved) {
    await ctx.tx.insert(inventoryGrant).values({
      personId: resolved.personId,
      termId: resolved.termId,
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      grantedById: actorId,
      revokedAt: input.enabled ? null : new Date(),
    });
  }
  await ctx.audit({
    action: "inventory.grant-changed",
    entityType: "inventory_source",
    entityId: input.sourceId,
    after: input,
  });
}

/** Comprueba que el material alcance en la franja y elige sus unidades, si se llevan por unidad. */
async function freeUnits(
  tx: Tx,
  item: typeof inventoryItem.$inferSelect,
  quantity: number,
  { startsAt, endsAt }: { startsAt: Date; endsAt: Date },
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

export async function reserve(ctx: CommandContext, raw: ReserveInput): Promise<{ id: string }> {
  const input = reserveSchema.parse(raw);
  const actorId = await lockActors(ctx.tx, ctx.actor, input.collectorId ? [input.collectorId] : []);
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const previousId = await checkLoanAllowance(ctx, input);
  if (previousId) return { id: previousId };
  if (startsAt >= endsAt || endsAt <= new Date()) throw new DomainError(t("T-4201"));
  if (new Set(input.lines.map((line) => line.itemId)).size !== input.lines.length)
    throw new DomainError(t("T-4202"));
  // Revocar y reservar comparten el ciclo del destinatario y este lock de la fuente.
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`inventory-source:${input.sourceKind}:${input.sourceId}`}, 0))`,
  );
  const source = await grantedSource(ctx.tx, actorId, input);
  const collectorId = input.collectorId ?? actorId;
  const collectorName = await assertCollector(
    ctx.tx,
    collectorId,
    { requesterId: actorId, committeeId: source.committeeId, termId: source.termId },
    false,
  );
  const requester = await getPersonRecord(actorId, ctx.tx);
  if (!requester) throw new DomainError(t("T-032"));
  const items = await lockItems(
    ctx.tx,
    input.lines.map((line) => line.itemId),
  );
  const unitsByItem = new Map<string, string[]>();
  for (const line of input.lines) {
    const item = items.find((entry) => entry.id === line.itemId);
    if (!item?.active) throw new DomainError(t("T-4203"));
    unitsByItem.set(item.id, await freeUnits(ctx.tx, item, line.quantity, { startsAt, endsAt }));
  }
  const [reservation] = await ctx.tx
    .insert(inventoryReservation)
    .values({
      requesterId: actorId,
      approvalId: input.approvalId,
      requestKey: input.requestKey,
      requesterName: nameOf(requester),
      termId: source.termId,
      sourceKind: input.sourceKind,
      sourceId: input.sourceId,
      committeeId: source.committeeId,
      editionId: source.editionId,
      scopeLabel: source.label,
      collectorId,
      collectorName,
      startsAt,
      endsAt,
    })
    .returning();
  if (!reservation) throw new Error("No se pudo crear la reserva");
  for (const line of input.lines) {
    const [created] = await ctx.tx
      .insert(inventoryReservationLine)
      .values({ reservationId: reservation.id, ...line })
      .returning();
    if (!created) throw new Error("No se pudo crear la línea de reserva");
    const units = unitsByItem.get(line.itemId) ?? [];
    if (units.length)
      await ctx.tx
        .insert(inventoryReservationUnit)
        .values(units.map((unitId) => ({ lineId: created.id, unitId })));
  }
  await ctx.audit({
    action: "inventory.reserved",
    entityType: "inventory_reservation",
    entityId: reservation.id,
    after: { ...input, collectorId },
  });
  return { id: reservation.id };
}

export async function cancelReservation(
  ctx: CommandContext,
  raw: CancelReservationInput,
): Promise<void> {
  const input = cancelSchema.parse(raw);
  const actorId = await lockActors(ctx.tx, ctx.actor);
  const access = await getInventoryContext(actorId, ctx.tx);
  const row = await lockReservation(ctx.tx, input.reservationId);
  if (!row || (!access.canManage && row.requesterId !== actorId)) throw new DomainError(t("T-032"));
  if (row.status === "CANCELLED") return;
  if (row.status !== "CONFIRMED") throw new DomainError(t("T-4207"));
  const reason = input.reason?.trim() ?? "";
  if (access.canManage && reason.length < 5) throw new DomainError(t("T-4208"));
  const lines = await reservationLines(ctx.tx, row.id);
  await lockItems(
    ctx.tx,
    lines.map((line) => line.itemId),
  );
  await ctx.tx
    .update(inventoryReservation)
    .set({ status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason })
    .where(eq(inventoryReservation.id, row.id));
  await ctx.audit({
    action: "inventory.cancelled",
    entityType: "inventory_reservation",
    entityId: row.id,
    after: { reason },
  });
}
