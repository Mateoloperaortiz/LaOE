import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { checkoutAs, readCatalog } from "@/modules/inventory";
import { sendReturnReminders } from "@/modules/inventory/domain/reminders";
import { reserveFromApprovedList } from "../factories/inventory-loan";
import { inventoryWorld, seedCables } from "../helpers/inventory";
import { requestedNotices } from "../helpers/records";
import { truncateAll } from "./db";

// Los avisos de devolución (ADR-191): uno cuando faltan 24 horas y otro al vencerse, a quien
// reservó y a quien recoge, una sola vez cada uno aunque la pasada horaria vuelva a mirar.

const actor = (personId: string) => ({ personId, ip: null, isAdmin: false });
const interval = { startsAt: "2026-10-30T13:00:00Z", endsAt: "2026-10-30T16:00:00Z" };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-29T12:00:00Z"));
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

async function prestamo() {
  const { vp, director, delegate, cml, ref } = await inventoryWorld();
  const item = await seedCables(vp, 5);
  const reserva = await reserveFromApprovedList(actor(director), {
    ...ref,
    ...interval,
    collectorId: delegate,
    lines: [{ itemId: item.id, quantity: 2 }],
  });
  const [catalog] = await readCatalog();
  if (!catalog) throw new Error("Falta el implemento");
  vi.setSystemTime(new Date(interval.startsAt));
  await checkoutAs(actor(cml), {
    reservationId: reserva.id,
    requestId: "retiro-avisos-1",
    collectorId: delegate,
    barcodes: [catalog.barcode],
  });
  return { reserva, director, delegate };
}

const correr = (at: string) =>
  runCommand(SYSTEM_ACTOR, (ctx) => sendReturnReminders(ctx, new Date(at)));

describe("los avisos de devolución del inventario", () => {
  it("avisa un día antes y al vencerse, a quien reservó y a quien recoge", async () => {
    const { reserva, director, delegate } = await prestamo();
    expect(await correr("2026-10-29T15:00:00Z")).toEqual({ soon: 0, overdue: 0 });
    expect(await correr("2026-10-29T16:00:00Z")).toEqual({ soon: 1, overdue: 0 });
    expect(await correr("2026-10-30T17:00:00Z")).toEqual({ soon: 0, overdue: 1 });
    expect(await correr("2026-10-30T19:00:00Z")).toEqual({ soon: 0, overdue: 0 });
    const enviados = await requestedNotices();
    expect(enviados.map((row) => row.dedupeKey).sort()).toEqual([
      `inventario-devolver:${reserva.id}`,
      `inventario-vencido:${reserva.id}`,
    ]);
    for (const aviso of enviados)
      expect(aviso.recipients.map((row) => row.personId).sort()).toEqual(
        [director, delegate].sort(),
      );
  });

  it("dos pasadas dentro de la misma ventana piden el aviso con la misma clave", async () => {
    const { reserva } = await prestamo();
    await correr("2026-10-30T16:30:00Z");
    await correr("2026-10-30T17:30:00Z");
    const claves = (await requestedNotices()).map((row) => row.dedupeKey);
    expect(new Set(claves)).toEqual(new Set([`inventario-vencido:${reserva.id}`]));
  });
});
