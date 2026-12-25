import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireRow, writtenRow } from "@/db/rows";
import { type Actor, runCommand, type Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { inventoryIncidentReferred } from "@/domain-events/inventory";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { inventoryIncident, inventoryIncidentStatus, inventoryReservation } from "../schema";
import { assertNotAnonymized, idInput, lockManager, lockOperator } from "./access";

export const INVENTORY_INCIDENT_STATUSES = inventoryIncidentStatus.enumValues;

const noteSchema = z.object({
  reservationId: idInput,
  note: z.string().trim().min(5).max(2000),
});
const managementSchema = z.object({
  incidentId: idInput,
  management: z.string().trim().min(5).max(4000),
  status: z.enum(["OPEN", "RESOLVED"]).optional(),
});

export function recordIncidentAs(
  actor: Actor,
  raw: z.input<typeof noteSchema>,
): Promise<{ id: string }> {
  return runCommand(actor, async (ctx) => {
    const input = noteSchema.parse(raw);
    const actorId = await lockOperator(ctx);
    const [reservation] = await ctx.tx
      .select()
      .from(inventoryReservation)
      .where(eq(inventoryReservation.id, input.reservationId));
    if (!reservation || !["OUT", "RETURNED"].includes(reservation.status))
      throw new DomainError(t("T-4207"));
    await assertNotAnonymized(ctx.tx, reservation.collectorId);
    const incident = await writtenRow(
      ctx.tx
        .insert(inventoryIncident)
        .values({ ...input, personId: reservation.collectorId, createdById: actorId })
        .returning({ id: inventoryIncident.id }),
    );
    await ctx.audit({
      action: "inventory.incident-created",
      entityType: "inventory_incident",
      entityId: incident.id,
      after: { reservationId: reservation.id },
    });
    return incident;
  });
}

async function lockIncident(tx: Tx, id: string) {
  return requireRow(
    tx.select().from(inventoryIncident).where(eq(inventoryIncident.id, id)).for("update"),
  );
}

export function manageIncidentAs(
  actor: Actor,
  raw: z.input<typeof managementSchema>,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const input = managementSchema.parse(raw);
    await lockManager(ctx);
    const incident = await lockIncident(ctx.tx, input.incidentId);
    await assertNotAnonymized(ctx.tx, incident.personId);
    const status = incident.referredAt ? "REFERRED" : (input.status ?? incident.status);
    await ctx.tx
      .update(inventoryIncident)
      .set({ management: input.management, status })
      .where(eq(inventoryIncident.id, incident.id));
    await ctx.audit({
      action: "inventory.incident-managed",
      entityType: "inventory_incident",
      entityId: incident.id,
      after: { status },
    });
  });
}

export function referIncidentAs(actor: Actor, input: { incidentId: string }): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const actorId = await lockManager(ctx);
    const incident = await lockIncident(ctx.tx, input.incidentId);
    if (incident.referredAt) return;
    if (!incident.management.trim()) throw new DomainError(t("T-4212"));
    const reservation = await requireRow(
      ctx.tx
        .select()
        .from(inventoryReservation)
        .where(eq(inventoryReservation.id, incident.reservationId)),
    );
    await ctx.tx
      .update(inventoryIncident)
      .set({ status: "REFERRED", referredAt: new Date(), referredById: actorId })
      .where(eq(inventoryIncident.id, incident.id));
    await ctx.emit(
      eventOf(inventoryIncidentReferred, {
        incidentId: incident.id,
        reservationId: reservation.id,
        personId: incident.personId,
        actorId,
        termId: reservation.termId,
        committeeId: reservation.committeeId,
      }),
    );
    await ctx.audit({
      action: "inventory.incident-referred",
      entityType: "inventory_incident",
      entityId: incident.id,
      after: { reservationId: reservation.id },
    });
  });
}
