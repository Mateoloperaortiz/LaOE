import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliveryCommands } from "@/app/api/mobile/_lib/deliveries";
import { inventoryScreen } from "@/app/api/mobile/_lib/inventory";
import { closeDb, getDb } from "@/db/client";
import { inventoryIncidentReferred } from "@/domain-events/inventory";
import type { Actor } from "@/modules/identity";
import {
  adjustStockAs,
  cancelReservationAs,
  checkoutAs,
  createItemAs,
  exportOwnInventoryData,
  getAvailability,
  getIncidentForReview,
  getInventoryContext,
  listIncidents,
  listReservations,
  manageIncidentAs,
  readCatalog,
  recordIncidentAs,
  referIncidentAs,
  returnAs,
  setReservationGrantAs,
  writeOffAs,
} from "@/modules/inventory";
import { inventoryItem, inventoryMovement, inventoryReservation } from "@/modules/inventory/schema";
import { listLogisticsSources, setLogisticsDirectorAs } from "@/modules/people";
import { sanction } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedConsent,
  seedEdition,
  seedEvent,
  seedVeteran,
} from "../factories";
import { actor, memberActor } from "../factories/actor";
import { reserveFromApprovedList } from "../factories/inventory-loan";
import { session } from "../helpers/current-actor";
import { inventoryWorld, manager, seedCables } from "../helpers/inventory";
import { firstThenSecond, holdTransaction } from "../helpers/locks";
import { warmPool } from "../helpers/pool";
import { outboxRows } from "../helpers/records";
import { truncateAll } from "./db";

vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"));

const { GET } = await import("@/app/api/mobile/screen/route");

const now = "2026-10-29T12:00:00Z";
const interval = { startsAt: "2026-10-30T13:00:00Z", endsAt: "2026-10-30T16:00:00Z" };
const laterInterval = { startsAt: "2026-11-02T13:00:00Z", endsAt: "2026-11-02T16:00:00Z" };

async function reservationView(personId: string, id: string) {
  const row = (await listReservations(personId)).find((entry) => entry.id === id);
  if (!row) throw new Error("Falta la reserva de prueba");
  return row;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

describe("inventario y préstamos de la OE", () => {
  it("en móvil, solo el operador vigente abre la entrega y recibe la ubicación de la reserva", async () => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp);
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      lines: [{ itemId: item.id, quantity: 3 }],
    });
    await Promise.all([world.director, world.cml].map((id) => seedConsent(id)));
    const path = encodeURIComponent(`/admin/inventario/entregas?reserva=${reservation.id}`);
    const read = (who: Actor) => {
      session.actor = who;
      return GET(new Request(`https://mi-oe.test/api/mobile/screen?path=${path}`));
    };
    const director = memberActor(world.director, { isAdmin: true });
    expect((await read(director)).status).toBe(404);
    expect((await read(memberActor(world.cml, { membershipStatus: "ON_LEAVE" }))).status).toBe(404);
    expect(await (await read(memberActor(world.cml))).json()).toMatchObject({
      delivery: {
        id: reservation.id,
        scope: world.cml,
        status: "CONFIRMED",
        items: [{ name: "Cables sintéticos", place: "Bodega sintética · Caja A", quantity: 3 }],
      },
    });
    await expect(
      deliveryCommands["delivery.incident"]?.run(director, {
        reservationId: reservation.id,
        note: "Incidente de prueba",
      }),
    ).rejects.toThrow(t("T-412"));
  });

  it("la VP administra y CML opera, sin conceder esas facultades a otro director", async () => {
    const world = await inventoryWorld();
    expect(await getInventoryContext(world.vp)).toMatchObject({
      canManage: true,
      canOperate: true,
    });
    expect(await getInventoryContext(world.cml)).toMatchObject({
      canManage: false,
      canOperate: true,
      canReserve: false,
    });
    expect(await getInventoryContext(world.director)).toMatchObject({
      canManage: false,
      canOperate: false,
      canReserve: true,
    });
    await expect(seedCables(world.cml)).rejects.toThrow(t("T-4200"));
    await expect(
      setReservationGrantAs(actor(world.director), { ...world.ref, enabled: false }),
    ).rejects.toThrow(t("T-4200"));
    await seedCables(world.vp);
    const catalog = await readCatalog();
    expect(catalog[0]).toMatchObject({
      total: 10,
      location: "Bodega sintética",
      box: "Caja A",
      mode: "QUANTITY",
    });
    expect(catalog[0]?.barcode).toMatch(/^OE-I-/);
  });

  it("confirma directamente, permite horarios consecutivos y calcula el pico de cantidades", async () => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp, 10);
    await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      lines: [{ itemId: item.id, quantity: 6 }],
    });
    await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      startsAt: interval.endsAt,
      endsAt: "2026-10-30T18:00:00Z",
      lines: [{ itemId: item.id, quantity: 6 }],
    });
    const [available] = await getAvailability({
      startsAt: interval.startsAt,
      endsAt: "2026-10-30T18:00:00Z",
    });
    expect(available?.available).toBe(4);
    await expect(
      reserveFromApprovedList(actor(world.director), {
        ...world.ref,
        ...interval,
        lines: [{ itemId: item.id, quantity: 5 }],
      }),
    ).rejects.toThrow(t("T-4203"));
    expect(await listReservations(world.delegate)).toHaveLength(2);
  });

  it("dos directores con una sola existencia no confirman dos reservas a la vez", async () => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp, 1);
    const otherCommittee = await seedCommittee("otro-inventario-sintetico");
    const other = await seedVeteran("otro.director.inventario.sintetico@eafit.edu.co");
    await seedCommitteeMembership(other, otherCommittee, world.termId, "LOGISTICA");
    const [source] = await listLogisticsSources(other);
    if (!source) throw new Error("Falta la segunda fuente");
    const otherRef = { sourceKind: source.kind, sourceId: source.id };
    await setReservationGrantAs(actor(world.vp), { ...otherRef, enabled: true });
    await warmPool();
    const held = await holdTransaction((tx) =>
      tx.select().from(inventoryItem).where(eq(inventoryItem.id, item.id)).for("update"),
    );
    const results = await firstThenSecond(
      held,
      () =>
        reserveFromApprovedList(actor(world.director), {
          ...world.ref,
          ...interval,
          lines: [{ itemId: item.id, quantity: 1 }],
        }),
      () =>
        reserveFromApprovedList(actor(other), {
          ...otherRef,
          ...interval,
          lines: [{ itemId: item.id, quantity: 1 }],
        }),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await getDb().select().from(inventoryReservation)).toHaveLength(1);
  });

  it("revocar impide reservar de nuevo y conserva la reserva y la cancelación propia", async () => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp);
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      lines: [{ itemId: item.id, quantity: 2 }],
    });
    await setReservationGrantAs(actor(world.vp), { ...world.ref, enabled: false });
    await expect(
      reserveFromApprovedList(actor(world.director), {
        ...world.ref,
        ...interval,
        lines: [{ itemId: item.id, quantity: 1 }],
      }),
    ).rejects.toThrow(t("T-4206"));
    await expect(
      cancelReservationAs(actor(world.delegate), { reservationId: reservation.id }),
    ).rejects.toThrow(t("T-032"));
    await expect(
      cancelReservationAs(actor(world.vp), { reservationId: reservation.id }),
    ).rejects.toThrow(t("T-4208"));
    await cancelReservationAs(actor(world.director), { reservationId: reservation.id });
    expect(await reservationView(world.director, reservation.id)).toMatchObject({
      status: "CANCELLED",
    });
  });

  it("una fuente retirada y reemplazada no hereda su permiso anterior", async () => {
    const world = await inventoryWorld();
    await setLogisticsDirectorAs(
      manager(world.vp),
      { kind: "COMMITTEE", committeeId: world.committeeId, termId: world.termId },
      { personId: world.director, assigned: false, coDirector: false },
    );
    await setLogisticsDirectorAs(
      manager(world.vp),
      { kind: "COMMITTEE", committeeId: world.committeeId, termId: world.termId },
      { personId: world.director, assigned: true, coDirector: false },
    );
    const [source] = await listLogisticsSources(world.director);
    expect(source?.id).not.toBe(world.source.id);
    expect(await getInventoryContext(world.director)).toMatchObject({ canReserve: false });
  });

  it("entrega solo dentro del horario, al mismo comité y con UID, y el reintento no duplica", async () => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp);
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      collectorId: world.delegate,
      lines: [{ itemId: item.id, quantity: 3 }],
    });
    const [catalogItem] = await readCatalog();
    if (!catalogItem) throw new Error("Falta el implemento");
    const input = {
      reservationId: reservation.id,
      requestId: "retiro-sintetico-1",
      collectorId: world.delegate,
      barcodes: [catalogItem.barcode],
    };
    await expect(checkoutAs(actor(world.cml), input)).rejects.toThrow(t("T-4207"));
    vi.setSystemTime(new Date(interval.startsAt));
    await expect(
      checkoutAs(actor(world.cml), { ...input, collectorId: world.director }),
    ).rejects.toThrow(t("T-4205"));
    await expect(
      checkoutAs(actor(world.cml), { ...input, collectorId: world.cml }),
    ).rejects.toThrow(t("T-4204"));
    await setReservationGrantAs(actor(world.vp), { ...world.ref, enabled: false });
    await checkoutAs(actor(world.cml), input);
    await checkoutAs(actor(world.cml), input);
    expect(await getDb().select().from(inventoryMovement)).toHaveLength(1);
    expect(await reservationView(world.director, reservation.id)).toMatchObject({
      status: "OUT",
      collectorId: world.delegate,
    });
    await expect(checkoutAs(actor(world.cml), { ...input, barcodes: ["OTRO"] })).rejects.toThrow(
      t("T-4210"),
    );
  });

  it.each([
    "actual",
    "anterior al aval",
  ] as const)("la devolución parcial conserva faltantes y daños en una reserva %s", async (version) => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp, 10);
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      collectorId: world.delegate,
      lines: [{ itemId: item.id, quantity: 5 }],
    });
    if (version === "anterior al aval") {
      await getDb()
        .update(inventoryReservation)
        .set({ approvalId: null, requestKey: null })
        .where(eq(inventoryReservation.id, reservation.id));
    }
    const future = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...laterInterval,
      lines: [{ itemId: item.id, quantity: 8 }],
    });
    expect(await reservationView(world.cml, future.id)).toMatchObject({
      conflicted: false,
      status: "CONFIRMED",
    });
    vi.setSystemTime(new Date(interval.startsAt));
    const [catalogItem] = await readCatalog();
    if (!catalogItem) throw new Error("Falta el material");
    await checkoutAs(actor(world.cml), {
      reservationId: reservation.id,
      requestId: "retiro-sintetico-2",
      collectorId: world.delegate,
      barcodes: [catalogItem.barcode],
    });
    const line = (await reservationView(world.cml, reservation.id)).lines[0];
    if (!line) throw new Error("Falta la línea");
    const returned = {
      reservationId: reservation.id,
      requestId: "entrada-sintetica-2",
      note: "Dos cables aún pendientes y uno averiado",
      lines: [{ lineId: line.id, quantity: 3, damagedQuantity: 1 }],
    };
    await returnAs(actor(world.cml), returned);
    await returnAs(actor(world.cml), returned);
    expect((await reservationView(world.cml, reservation.id)).lines[0]).toMatchObject({
      outstanding: 2,
      returned: 3,
    });
    const ownUrl = new URL("https://mi-oe.test/app/inventario?devoluciones=1");
    const returnedScreen = await inventoryScreen(memberActor(world.delegate), ownUrl);
    expect(returnedScreen?.sections[0]?.rows).toEqual([
      expect.objectContaining({
        id: reservation.id,
        loanReminder: { personId: world.delegate, endsAt: new Date(interval.endsAt).toISOString() },
      }),
    ]);
    expect((await inventoryScreen(memberActor(world.cml), ownUrl))?.sections[0]?.rows).toEqual([
      { id: "empty", title: t("T-5277") },
    ]);
    const [during] = await getAvailability(interval);
    expect(during).toMatchObject({ available: 7, quarantined: 1, total: 10 });
    vi.setSystemTime(new Date("2026-10-31T12:00:00Z"));
    const [late] = await getAvailability(laterInterval);
    expect(late?.available).toBe(0);
    expect(await reservationView(world.cml, reservation.id)).toMatchObject({
      overdue: true,
      status: "OUT",
    });
    expect(await reservationView(world.cml, future.id)).toMatchObject({
      conflicted: true,
      status: "CONFIRMED",
    });
    await expect(
      writeOffAs(actor(world.cml), {
        reservationId: reservation.id,
        requestId: "perdida-sintetica-1",
        lineId: line.id,
        quantity: 2,
        reason: "Pérdida revisada",
      }),
    ).rejects.toThrow(t("T-4200"));
    const loss = {
      reservationId: reservation.id,
      requestId: "perdida-sintetica-1",
      lineId: line.id,
      quantity: 2,
      reason: "Pérdida revisada con el responsable",
    };
    await writeOffAs(actor(world.vp), loss);
    await writeOffAs(actor(world.vp), loss);
    expect(await reservationView(world.cml, reservation.id)).toMatchObject({ status: "RETURNED" });
    expect((await inventoryScreen(memberActor(world.delegate), ownUrl))?.sections[0]?.rows).toEqual(
      [{ id: "empty", title: t("T-5277") }],
    );
    expect((await readCatalog())[0]).toMatchObject({ total: 8, quarantined: 1 });
    expect(await getDb().select().from(inventoryMovement)).toHaveLength(3);
    expect(await reservationView(world.cml, future.id)).toMatchObject({
      conflicted: true,
      status: "CONFIRMED",
    });
    await adjustStockAs(actor(world.vp), {
      itemId: item.id,
      delta: 1,
      reason: "Se reemplazó un cable perdido",
    });
    expect(await reservationView(world.cml, future.id)).toMatchObject({
      conflicted: false,
      status: "CONFIRMED",
    });
  });

  it("asigna etiquetas por unidad y rechaza devolver o dañar una unidad ajena", async () => {
    const world = await inventoryWorld();
    const item = await createItemAs(actor(world.vp), {
      name: "Sonido sintético",
      mode: "UNIT",
      total: 2,
      location: "Bodega",
      box: "Caja B",
    });
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      collectorId: world.delegate,
      lines: [{ itemId: item.id, quantity: 2 }],
    });
    const future = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...laterInterval,
      lines: [{ itemId: item.id, quantity: 1 }],
    });
    const futureUnitId = (await reservationView(world.cml, future.id)).lines[0]?.units[0]?.id;
    expect(await reservationView(world.cml, future.id)).toMatchObject({ conflicted: false });
    vi.setSystemTime(new Date(interval.startsAt));
    const line = (await reservationView(world.cml, reservation.id)).lines[0];
    if (!line) throw new Error("Falta la línea por unidad");
    expect(new Set(line.units.map((unit) => unit.barcode)).size).toBe(2);
    await checkoutAs(actor(world.cml), {
      reservationId: reservation.id,
      requestId: "retiro-unidades-1",
      collectorId: world.delegate,
      barcodes: line.units.map((unit) => unit.barcode),
    });
    const selected = line.units.find((unit) => unit.id === futureUnitId);
    const other = line.units.find((unit) => unit.id !== futureUnitId);
    if (!selected || !other) throw new Error("Faltan las unidades asignadas");
    await expect(
      returnAs(actor(world.cml), {
        reservationId: reservation.id,
        requestId: "entrada-unidades-ajena",
        lines: [{ lineId: line.id, quantity: 1, unitIds: ["ajena"] }],
      }),
    ).rejects.toThrow(t("T-4211"));
    await returnAs(actor(world.cml), {
      reservationId: reservation.id,
      requestId: "entrada-otra-unidad-1",
      lines: [{ lineId: line.id, quantity: 1, unitIds: [other.id] }],
    });
    vi.setSystemTime(new Date("2026-10-31T12:00:00Z"));
    // Queda otra unidad libre: el conflicto es de la etiqueta asignada, no de capacidad total.
    expect(await reservationView(world.cml, future.id)).toMatchObject({
      conflicted: true,
      status: "CONFIRMED",
    });
    await returnAs(actor(world.cml), {
      reservationId: reservation.id,
      requestId: "entrada-unidades-1",
      note: "Se recibió con daño en el conector",
      lines: [
        {
          lineId: line.id,
          quantity: 1,
          unitIds: [selected.id],
          damagedQuantity: 1,
          damagedUnitIds: [selected.id],
        },
      ],
    });
    expect((await readCatalog())[0]?.units.find((unit) => unit.id === selected.id)?.state).toBe(
      "QUARANTINED",
    );
    expect(await reservationView(world.cml, future.id)).toMatchObject({ conflicted: true });
    await adjustStockAs(actor(world.vp), {
      itemId: item.id,
      delta: 0,
      reason: "Unidad reparada y revisada",
      releaseQuarantine: 1,
      unitIds: [selected.id],
    });
    expect((await readCatalog())[0]?.units.find((unit) => unit.id === selected.id)?.state).toBe(
      "AVAILABLE",
    );
    expect(await reservationView(world.cml, future.id)).toMatchObject({
      conflicted: false,
      status: "CONFIRMED",
    });
  });

  it("CML anota, VP gestiona y remite una vez sin registrar sanciones ni liberar pendientes", async () => {
    const world = await inventoryWorld();
    const item = await seedCables(world.vp);
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...world.ref,
      ...interval,
      collectorId: world.delegate,
      lines: [{ itemId: item.id, quantity: 2 }],
    });
    vi.setSystemTime(new Date(interval.startsAt));
    const [catalogItem] = await readCatalog();
    if (!catalogItem) throw new Error("Falta el material");
    await checkoutAs(actor(world.cml), {
      reservationId: reservation.id,
      requestId: "retiro-incidencia-1",
      collectorId: world.delegate,
      barcodes: [catalogItem.barcode],
    });
    const incident = await recordIncidentAs(actor(world.cml), {
      reservationId: reservation.id,
      note: "Falta devolver ambos cables del préstamo",
    });
    await expect(listIncidents(world.director)).rejects.toThrow(t("T-4200"));
    await expect(referIncidentAs(actor(world.vp), { incidentId: incident.id })).rejects.toThrow(
      t("T-4212"),
    );
    await expect(
      manageIncidentAs(actor(world.cml), {
        incidentId: incident.id,
        management: "Se contactó al responsable",
      }),
    ).rejects.toThrow(t("T-4200"));
    await manageIncidentAs(actor(world.vp), {
      incidentId: incident.id,
      management: "Se contactó al responsable, aún no ha respondido",
      status: "RESOLVED",
    });
    expect((await reservationView(world.cml, reservation.id)).lines[0]?.outstanding).toBe(2);
    await referIncidentAs(actor(world.vp), { incidentId: incident.id });
    await referIncidentAs(actor(world.vp), { incidentId: incident.id });
    const events = await outboxRows(inventoryIncidentReferred.type);
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).not.toHaveProperty("management");
    expect(await getDb().select().from(sanction)).toHaveLength(0);
    expect(await getIncidentForReview(incident.id, world.director)).toBeNull();
    const own = await exportOwnInventoryData(world.delegate);
    expect(own.data.inventoryReservations[0]).toMatchObject({
      id: reservation.id,
      asRequester: false,
      asCollector: true,
    });
    expect(own.data.inventoryIncidents[0]).toMatchObject({ id: incident.id, status: "REFERRED" });
    const serialized = JSON.stringify(own);
    expect(serialized).not.toContain("Falta devolver");
    expect(serialized).not.toContain("no ha respondido");
    expect(serialized).not.toContain(world.director);
    expect(serialized).not.toContain(world.cml);
    expect(serialized).not.toContain("00 11 22 33");
    expect(await getIncidentForReview(incident.id, world.delegate)).toMatchObject({
      status: "REFERRED",
      personId: world.delegate,
    });
  });

  it("un macroevento permite recoger solo a la dirección que reservó", async () => {
    const world = await inventoryWorld();
    const eventId = await seedEvent("inventiva", "Macroevento sintético");
    const editionId = await seedEdition(eventId, "sintetico", "Edición sintética", {
      startsAt: new Date("2026-11-20T12:00:00Z"),
    });
    await setLogisticsDirectorAs(
      manager(world.vp),
      { kind: "MACROEVENT", editionId },
      { personId: world.director, assigned: true, coDirector: true },
    );
    const source = (await listLogisticsSources(world.director)).find(
      (entry) => entry.editionId === editionId,
    );
    if (!source) throw new Error("Falta la fuente de macroevento");
    const ref = { sourceKind: source.kind, sourceId: source.id };
    await setReservationGrantAs(actor(world.vp), { ...ref, enabled: true });
    const item = await seedCables(world.vp);
    await expect(
      reserveFromApprovedList(actor(world.director), {
        ...ref,
        ...interval,
        collectorId: world.delegate,
        lines: [{ itemId: item.id, quantity: 1 }],
      }),
    ).rejects.toThrow(t("T-4204"));
    const reservation = await reserveFromApprovedList(actor(world.director), {
      ...ref,
      ...interval,
      lines: [{ itemId: item.id, quantity: 1 }],
    });
    expect(await reservationView(world.director, reservation.id)).toMatchObject({
      editionId,
      collectorId: world.director,
      committeeId: null,
    });
  });
});
