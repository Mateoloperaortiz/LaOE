import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { checkoutAs, readCatalog } from "@/modules/inventory";
import { sendReturnReminders } from "@/modules/inventory/domain/reminders";
import { actor } from "../factories/actor";
import { reserveFromApprovedList } from "../factories/inventory-loan";
import { inventoryWorld, seedCables } from "../helpers/inventory";
import { requestedNotices } from "../helpers/records";
import { truncateAll } from "./db";

// Los avisos de devolución (ADR-191): uno cuando faltan 24 horas y otro al vencerse, a quien
// reservó y a quien recoge, una sola vez cada uno aunque la pasada horaria vuelva a mirar.

const interval = { startsAt: "2026-10-30T13:00:00Z", endsAt: "2026-10-30T16:00:00Z" };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-29T12:00:00Z"));
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

async function loan() {
  const { vp, director, delegate, cml, ref } = await inventoryWorld();
  const item = await seedCables(vp, 5);
  const reservation = await reserveFromApprovedList(actor(director), {
    ...ref,
    ...interval,
    collectorId: delegate,
    lines: [{ itemId: item.id, quantity: 2 }],
  });
  const [catalogItem] = await readCatalog();
  if (!catalogItem) throw new Error("Falta el implemento");
  vi.setSystemTime(new Date(interval.startsAt));
  await checkoutAs(actor(cml), {
    reservationId: reservation.id,
    requestId: "retiro-avisos-1",
    collectorId: delegate,
    barcodes: [catalogItem.barcode],
  });
  return { reservation, director, delegate };
}

const run = (at: string) =>
  runCommand(SYSTEM_ACTOR, (ctx) => sendReturnReminders(ctx, new Date(at)));

describe("los avisos de devolución del inventario", () => {
  it("avisa un día antes y al vencerse, a quien reservó y a quien recoge", async () => {
    const { reservation, director, delegate } = await loan();
    expect(await run("2026-10-29T15:00:00Z")).toEqual({ soon: 0, overdue: 0 });
    expect(await run("2026-10-29T16:00:00Z")).toEqual({ soon: 1, overdue: 0 });
    expect(await run("2026-10-30T17:00:00Z")).toEqual({ soon: 0, overdue: 1 });
    expect(await run("2026-10-30T19:00:00Z")).toEqual({ soon: 0, overdue: 0 });
    const sent = await requestedNotices();
    expect(sent.map((row) => row.dedupeKey).sort()).toEqual([
      `inventario-devolver:${reservation.id}`,
      `inventario-vencido:${reservation.id}`,
    ]);
    for (const notice of sent)
      expect(notice.recipients.map((row) => row.personId).sort()).toEqual(
        [director, delegate].sort(),
      );
  });

  it("dos pasadas dentro de la misma ventana piden el aviso con la misma clave", async () => {
    const { reservation } = await loan();
    await run("2026-10-30T16:30:00Z");
    await run("2026-10-30T17:30:00Z");
    const keys = (await requestedNotices()).map((row) => row.dedupeKey);
    expect(new Set(keys)).toEqual(new Set([`inventario-vencido:${reservation.id}`]));
  });
});
