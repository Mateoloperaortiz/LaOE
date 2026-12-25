import { and, eq, isNull } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { checkoutAs, createItemAs, setReservationGrantAs } from "@/modules/inventory";
import { inventoryItem, inventoryReservation } from "@/modules/inventory/schema";
import {
  currentInventoryManagerRole,
  listLogisticsSources,
  removeAppointmentAs,
  resolveLogisticsSource,
  setLogisticsDirectorAs,
} from "@/modules/people";
import { listDirectory } from "@/modules/people/domain/directory";
import { anonymizePerson } from "@/modules/people/domain/membership";
import {
  collectPersonalData,
  ownContactSchema,
  requestDeletion,
  updateOwnContact,
} from "@/modules/people/domain/own-data";
import { getPersonRecord } from "@/modules/people/domain/persons";
import { appointment, committeeRoleAssignment, membership, person } from "@/modules/people/schema";
import { removeMemberAs } from "@/modules/permanence";
import { hasWorkCommitteeMembership } from "@/modules/permanence/domain/work-committees";
import { workGroupMembership } from "@/modules/permanence/schema";
import { auditLog } from "@/modules/system/schema";
import { DomainError } from "@/shared/lib/errors";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedEdition,
  seedEvent,
  seedMember,
  seedPermission,
  seedTerm,
  seedVeteran,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { reserveFromApprovedList } from "../factories/inventory-loan";
import { manager } from "../helpers/inventory";
import { firstThenSecond, holdTransaction, outcome } from "../helpers/locks";
import { truncateAll } from "./db";

async function fixture() {
  const termId = await seedTerm("2026-2");
  const vp = await seedMember("vp.admin.sintetica@eafit.edu.co");
  await seedAppointment(vp, termId, "VP_ADMIN");
  const committeeId = await seedCommittee("inventario-sintetico");
  const candidate = await seedVeteran("logistica.sintetica@eafit.edu.co");
  await seedCommitteeMembership(candidate, committeeId, termId, "MERCADEO", { coDirector: true });
  return { termId, vp, committeeId, candidate };
}

/** La VP pone o retira a esa persona como titular de Logística del comité. */
function setLogistics(
  { vp, committeeId, termId }: Awaited<ReturnType<typeof fixture>>,
  input: { personId: string; assigned: boolean },
) {
  return setLogisticsDirectorAs(
    manager(vp),
    { kind: "COMMITTEE", committeeId, termId },
    { ...input, coDirector: false },
  );
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-29T17:00:00Z"));
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

describe("dirección logística con alcance limitado", () => {
  it("la VP vigente asigna y retira solo Logística conservando Mercadeo y la historia del origen", async () => {
    const world = await fixture();
    expect(await currentInventoryManagerRole(world.vp)).toBe("VP");
    await setLogistics(world, { personId: world.candidate, assigned: true });
    const sources = await listLogisticsSources(world.candidate);
    expect(sources).toHaveLength(1);
    const source = sources[0];
    if (!source) throw new Error("Falta la fuente logística sintética");
    expect(source).toMatchObject({
      kind: "COMMITTEE_ASSIGNMENT",
      personId: world.candidate,
      committeeId: world.committeeId,
      editionId: null,
      live: true,
    });
    await setLogistics(world, { personId: world.candidate, assigned: false });
    expect(await resolveLogisticsSource(source)).toMatchObject({ live: false });
    const live = await getDb()
      .select()
      .from(committeeRoleAssignment)
      .where(
        and(
          eq(committeeRoleAssignment.personId, world.candidate),
          isNull(committeeRoleAssignment.endedAt),
        ),
      );
    expect(live.map((row) => row.roleCode)).toEqual(["MERCADEO"]);
    await setLogistics(world, { personId: world.candidate, assigned: true });
    expect((await listLogisticsSources(world.candidate))[0]?.id).not.toBe(source.id);
  });

  it("rechaza una VP de otro semestre y una asignación sin pertenencia al comité", async () => {
    const world = await fixture();
    const past = await seedTerm("2026-1");
    const oldVp = await seedMember("vp.anterior.sintetica@eafit.edu.co");
    await seedAppointment(oldVp, past, "VP_ADMIN");
    expect(await currentInventoryManagerRole(oldVp)).toBeNull();
    const scope = {
      kind: "COMMITTEE" as const,
      committeeId: world.committeeId,
      termId: world.termId,
    };
    const input = { personId: world.candidate, assigned: true, coDirector: false };
    await expect(setLogisticsDirectorAs(manager(oldVp), scope, input)).rejects.toThrow(DomainError);
    const outsider = await seedVeteran("sin.comite.sintetica@eafit.edu.co");
    await expect(
      setLogisticsDirectorAs(manager(world.vp), scope, { ...input, personId: outsider }),
    ).rejects.toThrow(DomainError);
    expect(await listLogisticsSources(world.candidate)).toEqual([]);
  });

  it("respeta las inhabilidades y no desplaza al titular de Logística de otra persona", async () => {
    const world = await fixture();
    const newbie = await seedMember("nuevo.logistica.sintetico@eafit.edu.co");
    await seedCommitteeMembership(newbie, world.committeeId, world.termId);
    await expect(setLogistics(world, { personId: newbie, assigned: true })).rejects.toThrow(
      DomainError,
    );
    await setLogistics(world, { personId: world.candidate, assigned: true });
    const other = await seedVeteran("otra.logistica.sintetica@eafit.edu.co");
    await seedCommitteeMembership(other, world.committeeId, world.termId);
    await expect(setLogistics(world, { personId: other, assigned: true })).rejects.toThrow(
      DomainError,
    );
    expect(await listLogisticsSources(other)).toEqual([]);
    expect(await listLogisticsSources(world.candidate)).toHaveLength(1);
  });

  it("habilita la mesa logística de una edición futura sin duplicar cargos ni tocar otras áreas", async () => {
    const world = await fixture();
    const future = await seedTerm("2027-1");
    const eventId = await seedEvent("inventiva", "Inventiva sintética");
    const editionId = await seedEdition(eventId, "sintetica-2027", "Edición sintética", {
      startsAt: new Date("2027-03-15T15:00:00Z"),
    });
    const scope = { kind: "MACROEVENT" as const, editionId };
    const input = { personId: world.candidate, assigned: true, coDirector: true };
    await setLogisticsDirectorAs(manager(world.vp), scope, input);
    const sources = await listLogisticsSources(world.candidate);
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({
      kind: "MACROEVENT_APPOINTMENT",
      termId: future,
      editionId,
      live: true,
    });
    expect(await setLogisticsDirectorAs(manager(world.vp), scope, input)).toEqual({
      changed: false,
    });
    const before = sources[0];
    if (!before) throw new Error("Falta el cargo de macroevento sintético");
    await setLogisticsDirectorAs(manager(world.vp), scope, { ...input, assigned: false });
    expect(await resolveLogisticsSource(before)).toBeNull();
    expect(
      await getDb().select().from(appointment).where(eq(appointment.editionId, editionId)),
    ).toEqual([]);
  });

  it("no habilita fuentes de semestres pasados ni personas en licencia", async () => {
    const world = await fixture();
    await setLogistics(world, { personId: world.candidate, assigned: true });
    const [source] = await listLogisticsSources(world.candidate);
    if (!source) throw new Error("Falta la fuente sintética");
    await getDb()
      .update(membership)
      .set({ status: "ON_LEAVE" })
      .where(eq(membership.personId, world.candidate));
    expect(await resolveLogisticsSource(source)).toMatchObject({ live: false });
    vi.setSystemTime(new Date("2027-02-01T17:00:00Z"));
    expect(await currentInventoryManagerRole(world.vp)).toBeNull();
    expect(await listLogisticsSources(world.candidate)).toEqual([]);
  });

  it("reconoce solo la pertenencia viva al CML de ese semestre", async () => {
    const world = await fixture();
    const groupId = await seedWorkGroup(world.termId, "CML sintético", {
      kind: "WORK_COMMITTEE",
      code: "CML",
    });
    const rowId = await seedWorkGroupMembership(groupId, world.candidate);
    expect(await hasWorkCommitteeMembership(world.candidate, world.termId, "CML")).toBe(true);
    await getDb()
      .update(workGroupMembership)
      .set({ leftAt: new Date() })
      .where(eq(workGroupMembership.id, rowId));
    expect(await hasWorkCommitteeMembership(world.candidate, world.termId, "CML")).toBe(false);
    await getDb()
      .update(workGroupMembership)
      .set({ leftAt: null })
      .where(eq(workGroupMembership.id, rowId));
    const past = await seedTerm("2026-1");
    expect(await hasWorkCommitteeMembership(world.candidate, past, "CML")).toBe(false);
    await getDb()
      .update(membership)
      .set({ status: "ON_LEAVE" })
      .where(eq(membership.personId, world.candidate));
    expect(await hasWorkCommitteeMembership(world.candidate, world.termId, "CML")).toBe(false);
  });
});

describe("UID privado del carnet universitario", () => {
  it("exige UID al guardar el perfil y evita que dos integrantes compartan el mismo carnet", async () => {
    const world = await fixture();
    expect(ownContactSchema.safeParse({ phone: "", personalEmail: "" }).success).toBe(false);
    await runCommand({ personId: world.candidate, ip: null }, (ctx) =>
      updateOwnContact(ctx, world.candidate, { cardUid: "001122aa", phone: "", personalEmail: "" }),
    );
    expect(await getPersonRecord(world.candidate)).toMatchObject({ cardUid: "00 11 22 AA" });
    await expect(
      runCommand({ personId: world.vp, ip: null }, (ctx) =>
        updateOwnContact(ctx, world.vp, { cardUid: "00:11:22:aa", phone: "", personalEmail: "" }),
      ),
    ).rejects.toThrow(DomainError);
    expect((await getPersonRecord(world.vp))?.cardUid).toBeNull();
    expect((await collectPersonalData(world.candidate))?.person.cardUid).toBe("00 11 22 AA");
    expect(
      JSON.stringify(await listDirectory({ q: "", committeeId: null, page: 1, pageSize: 20 })),
    ).not.toContain("00 11 22 AA");
  });

  it("anonimiza el UID y elimina su valor de la auditoría personal", async () => {
    const world = await fixture();
    await runCommand({ personId: world.candidate, ip: null }, (ctx) =>
      updateOwnContact(ctx, world.candidate, {
        cardUid: "00 11 22 AA",
        phone: "",
        personalEmail: "",
      }),
    );
    await runCommand({ personId: world.candidate, ip: null }, (ctx) =>
      requestDeletion(ctx, world.candidate),
    );
    await runCommand(SYSTEM_ACTOR, (ctx) => anonymizePerson(ctx, world.candidate));
    const [row] = await getDb().select().from(person).where(eq(person.id, world.candidate));
    expect(row?.cardUid).toBeNull();
    expect(
      JSON.stringify(
        await getDb().select().from(auditLog).where(eq(auditLog.entityId, world.candidate)),
      ),
    ).not.toContain("00 11 22 AA");
  });
});

describe("barreras de retiro de cargos y pertenencias logísticas", () => {
  async function macroFixture() {
    const world = await fixture();
    const support = await seedMember("soporte.barrera.sintetica@eafit.edu.co");
    await seedPermission(support, "ADMIN");
    const eventId = await seedEvent("inventiva", "Inventiva sintética");
    const editionId = await seedEdition(eventId, "barrera-sintetica", "Edición de barrera", {
      startsAt: new Date("2026-11-15T15:00:00Z"),
    });
    await setLogisticsDirectorAs(
      manager(world.vp),
      { kind: "MACROEVENT", editionId },
      { personId: world.candidate, assigned: true },
    );
    const [source] = await listLogisticsSources(world.candidate);
    if (!source) throw new Error("Falta el origen de la barrera sintética");
    await setReservationGrantAs(manager(world.vp), {
      sourceKind: source.kind,
      sourceId: source.id,
      enabled: true,
    });
    const item = await createItemAs(manager(world.vp), {
      name: "Material sintético",
      mode: "QUANTITY",
      total: 1,
      location: "Bodega sintética",
      box: "Caja sintética",
    });
    const reserve = () =>
      reserveFromApprovedList(
        { personId: world.candidate, ip: null },
        {
          sourceKind: source.kind,
          sourceId: source.id,
          startsAt: "2026-10-30T15:00:00Z",
          endsAt: "2026-10-30T16:00:00Z",
          lines: [{ itemId: item.id, quantity: 1 }],
        },
      );
    const remove = () =>
      removeAppointmentAs({ personId: support, ip: null }, source.id, { editionId });
    return { ...world, source, item, reserve, remove };
  }

  it("el retiro desde la mesa existente espera a una reserva que ya pasó la guarda", async () => {
    const world = await macroFixture();
    const held = await holdTransaction((tx) =>
      tx.select().from(inventoryItem).where(eq(inventoryItem.id, world.item.id)).for("update"),
    );
    const results = await firstThenSecond(held, world.reserve, world.remove);
    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    expect(await resolveLogisticsSource(world.source)).toBeNull();
    expect(await getDb().select().from(inventoryReservation)).toHaveLength(1);
    await expect(world.reserve()).rejects.toThrow(DomainError);
  });

  it("reservar espera al retiro ya iniciado y relee que el cargo dejó de existir", async () => {
    const world = await macroFixture();
    const held = await holdTransaction((tx) =>
      tx.select().from(appointment).where(eq(appointment.id, world.source.id)).for("update"),
    );
    const results = await firstThenSecond(held, world.remove, world.reserve);
    expect(results[0]?.status).toBe("fulfilled");
    expect(results[1]?.status).toBe("rejected");
    expect(await getDb().select().from(inventoryReservation)).toEqual([]);
    expect(await resolveLogisticsSource(world.source)).toBeNull();
  });

  it("retirar del CML espera a la salida física que ya pasó la guarda del operador", async () => {
    const world = await fixture();
    await setLogisticsDirectorAs(
      manager(world.vp),
      { kind: "COMMITTEE", committeeId: world.committeeId, termId: world.termId },
      { personId: world.candidate, assigned: true },
    );
    const [source] = await listLogisticsSources(world.candidate);
    if (!source) throw new Error("Falta el origen sintético");
    await setReservationGrantAs(manager(world.vp), {
      sourceKind: source.kind,
      sourceId: source.id,
      enabled: true,
    });
    await getDb()
      .update(person)
      .set({ cardUid: "00 11 22 AA" })
      .where(eq(person.id, world.candidate));
    const operator = await seedMember("cml.barrera.sintetica@eafit.edu.co");
    const groupId = await seedWorkGroup(world.termId, "CML de barrera", {
      kind: "WORK_COMMITTEE",
      code: "CML",
    });
    await seedWorkGroupMembership(groupId, operator);
    const item = await createItemAs(manager(world.vp), {
      name: "Material de salida",
      mode: "QUANTITY",
      total: 1,
      location: "Bodega sintética",
      box: "Caja sintética",
    });
    const reservation = await reserveFromApprovedList(
      { personId: world.candidate, ip: null },
      {
        sourceKind: source.kind,
        sourceId: source.id,
        startsAt: "2026-10-29T17:01:00Z",
        endsAt: "2026-10-29T18:00:00Z",
        lines: [{ itemId: item.id, quantity: 1 }],
      },
    );
    vi.setSystemTime(new Date("2026-10-29T17:02:00Z"));
    const [stored] = await getDb()
      .select()
      .from(inventoryItem)
      .where(eq(inventoryItem.id, item.id));
    if (!stored) throw new Error("Falta el material sintético");
    const held = await holdTransaction((tx) =>
      tx.select().from(inventoryItem).where(eq(inventoryItem.id, item.id)).for("update"),
    );
    const checkout = () =>
      checkoutAs(
        { personId: operator, ip: null },
        {
          reservationId: reservation.id,
          requestId: "cml-membership-barrier-checkout",
          collectorId: world.candidate,
          barcodes: [stored.barcode],
        },
      );
    const results = await firstThenSecond(held, checkout, () =>
      removeMemberAs({ personId: world.vp, ip: null }, groupId, operator),
    );
    expect(results.map(outcome)).toEqual(["ok", "ok"]);
    expect(await hasWorkCommitteeMembership(operator, world.termId, "CML")).toBe(false);
    const [updated] = await getDb()
      .select()
      .from(inventoryReservation)
      .where(eq(inventoryReservation.id, reservation.id));
    expect(updated?.status).toBe("OUT");
    await expect(
      checkoutAs(
        { personId: operator, ip: null },
        {
          reservationId: reservation.id,
          requestId: "cml-membership-barrier-after-removal",
          collectorId: world.candidate,
          barcodes: [stored.barcode],
        },
      ),
    ).rejects.toThrow(DomainError);
  });
});
