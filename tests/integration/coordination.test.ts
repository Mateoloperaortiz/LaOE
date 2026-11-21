import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { notificationRequested } from "@/domain-events/comms";
import {
  addSpaceAs,
  cancelSpaceAs,
  decideSpaceAs,
  requestSpaceAs,
  revokeSpaceAs,
  setSpaceActiveAs,
  spaceBookingsFor,
  spaceCatalogFor,
  withdrawSpaceAs,
} from "@/modules/inventory";
import {
  reportConflictAs,
  reportedConflictsFor,
  resolveConflictAs,
  weeklyScheduleConflicts,
} from "@/modules/participation";
import { APPOINTMENT_KINDS, listLogisticsSources } from "@/modules/people";
import { appointment, committeeRoleAssignment } from "@/modules/people/schema";
import { auditLog, outbox } from "@/modules/system/schema";
import { t, tLabels, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedOccasion,
  seedPermission,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

const now = new Date("2026-09-16T14:00:00Z");
const start = new Date("2026-09-18T14:00:00Z"),
  end = new Date("2026-09-18T15:00:00Z");
const actor = (personId: string) => ({ personId, ip: null });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

it("Logística pide sin concesión de bodega y la VP serializa el uso de un mismo espacio", async () => {
  const term = await seedTerm("2026-2"),
    committee = await seedCommittee("a8-sala");
  const vp = await seedMember("a8-vp@eafit.edu.co"),
    dir = await seedMember("a8-log@eafit.edu.co"),
    other = await seedMember("a8-otro@eafit.edu.co");
  await seedAppointment(vp, term, "VP_ADMIN");
  await seedCommitteeMembership(dir, committee, term, "LOGISTICA");
  const [source] = await listLogisticsSources(dir);
  if (!source) throw Error("Falta Logística");
  await expect(addSpaceAs(actor(other), "Sala de ensayo")).rejects.toThrow();
  expect(() => addSpaceAs(actor(vp), "La valla")).toThrow();
  const spaceId = await addSpaceAs(actor(vp), "Sala de ensayo");
  expect(await addSpaceAs(actor(vp), "SALA DE ENSAYO")).toBe(spaceId);
  const input = {
    id: createId(),
    spaceId,
    sourceId: source.id,
    sourceKind: source.kind,
    startsAt: start,
    endsAt: end,
    purpose: "Ensayo sintético",
  };
  await expect(requestSpaceAs(actor(other), input)).rejects.toThrow();
  expect(await requestSpaceAs(actor(dir), input)).toBe(input.id);
  expect(await requestSpaceAs(actor(dir), input)).toBe(input.id);
  const second = await requestSpaceAs(actor(dir), { ...input, id: createId() });
  const decisions = await Promise.allSettled(
    [input.id, second].map((id) => decideSpaceAs(actor(vp), id, { decision: "APPROVED" })),
  );
  expect(decisions.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  const rows = await spaceBookingsFor(dir);
  const approved = rows.find((r) => r.status === "APPROVED"),
    pending = rows.find((r) => r.status === "PENDING");
  if (!approved || !pending) throw Error("Faltan las dos solicitudes");
  await decideSpaceAs(actor(vp), approved.id, { decision: "APPROVED" });
  expect(() => decideSpaceAs(actor(vp), pending.id, { decision: "REJECTED" })).toThrow();
  await decideSpaceAs(actor(vp), pending.id, {
    decision: "REJECTED",
    note: "La sala ya está ocupada",
  });
  expect(await spaceBookingsFor(other)).toHaveLength(0);
  const next = await requestSpaceAs(actor(dir), {
    ...input,
    id: createId(),
    startsAt: end,
    endsAt: new Date(+end + 3600000),
  });
  await decideSpaceAs(actor(vp), next, { decision: "APPROVED" });
  await setSpaceActiveAs(actor(vp), spaceId, false);
  await expect(requestSpaceAs(actor(dir), { ...input, id: createId() })).rejects.toThrow();
  expect((await spaceBookingsFor(dir)).filter((r) => r.status === "APPROVED")).toHaveLength(2);
});

it("los cruces sin acuerdo van a GH entre macroeventos y a Administrativa con un comité", async () => {
  const term = await seedTerm("2026-2");
  const vp = await seedMember("agenda-adm@eafit.edu.co"),
    gh = await seedMember("agenda-gh@eafit.edu.co"),
    director = await seedMember("agenda-direccion@eafit.edu.co"),
    peer = await seedMember("agenda-par@eafit.edu.co"),
    outsider = await seedMember("agenda-otra@eafit.edu.co");
  await seedAppointment(vp, term, "VP_ADMIN");
  await seedAppointment(gh, term, "VP_GH");
  const editions = await Promise.all(
    ["inventiva", "dias-eafit"].map(async (slug) =>
      seedEdition(await seedEvent(slug, slug), slug + "-26", slug),
    ),
  );
  const [a, b] = editions;
  if (!a || !b) throw Error("Faltan ediciones");
  await seedMacroeventDirector(director, term, a, "GESTION_HUMANA");
  await seedMacroeventDirector(peer, term, b, "GESTION_HUMANA");
  const committee = await seedCommittee("a8-plan");
  const logistics = await seedMember("agenda-logistica@eafit.edu.co");
  await seedCommitteeMembership(logistics, committee, term, "LOGISTICA");
  for (const [edition, title] of [
    [a, "Plan Inventiva"],
    [b, "Plan DÍAS"],
  ] as const)
    await seedOccasion(term, {
      kind: "EDITION_SESSION",
      editionId: edition,
      title,
      status: "DRAFT",
      startsAt: start,
      endsAt: end,
    });
  await seedOccasion(term, {
    committeeId: committee,
    title: "Plan de comité",
    startsAt: start,
    endsAt: end,
  });
  await seedOccasion(term, {
    title: "Comienza al terminar",
    startsAt: end,
    endsAt: new Date(+end + 3600000),
  });
  const day = "2026-09-14";
  const pairs = await weeklyScheduleConflicts(director, day);
  expect(pairs).toHaveLength(2);
  expect(await weeklyScheduleConflicts(outsider, day)).toHaveLength(0);
  for (const pair of pairs) {
    const isMacro = pair.firstTitle.includes("Plan") && pair.secondTitle.includes("Plan");
    expect(pair.seat).toBe(isMacro ? "VP_GH" : "VP_ADMIN");
    const report = {
      day,
      pairKey: pair.pairKey,
      attempts: "Las direcciones revisaron dos horarios sin acordar uno.",
    };
    await expect(reportConflictAs(actor(outsider), report)).rejects.toThrow();
    const results = await Promise.all([
      reportConflictAs(actor(director), report),
      reportConflictAs(actor(director), report),
    ]);
    const id = results[0];
    expect(results[1]).toBe(id);
    await expect(
      resolveConflictAs(actor(isMacro ? vp : gh), id, "Cambiar el horario"),
    ).rejects.toThrow();
    await resolveConflictAs(actor(isMacro ? gh : vp), id, "El segundo equipo moverá su reunión.");
    await resolveConflictAs(actor(isMacro ? gh : vp), id, "El segundo equipo moverá su reunión.");
    expect((await reportedConflictsFor(peer)).some((r) => r.id === id)).toBe(isMacro);
    if (!isMacro) {
      const [theirs] = await reportedConflictsFor(logistics);
      expect(theirs?.id).toBe(id);
      expect([theirs?.firstTitle, theirs?.secondTitle]).toContain("Plan de comité");
      const [decision] = await reportedConflictsFor(vp);
      expect([decision?.firstTitle, decision?.secondTitle]).toContain("Plan de comité");
    }
  }
  expect(await reportedConflictsFor(outsider)).toHaveLength(0);
  expect((await reportedConflictsFor(director)).filter((r) => r.resolvedAt)).toHaveLength(2);
});

const notices = async () =>
  (await getDb().select().from(outbox).where(eq(outbox.eventType, notificationRequested.type))).map(
    (row) => notificationRequested.schema.parse(row.payload),
  );
const recipientsOf = async (dedupeKey: string) =>
  (await notices())
    .filter((notice) => notice.dedupeKey === dedupeKey)
    .flatMap((notice) => notice.recipients.map((r) => r.personId))
    .sort();

it("el espacio de una edición del semestre siguiente lo avisa y lo decide la VP del semestre vigente", async () => {
  const term = await seedTerm("2026-2");
  const next = await seedTerm("2027-1");
  const vp = await seedMember("a8-vp-vigente@eafit.edu.co"),
    nextVp = await seedMember("a8-vp-siguiente@eafit.edu.co"),
    director = await seedMember("a8-logistica-siguiente@eafit.edu.co");
  await seedAppointment(vp, term, "VP_ADMIN");
  await seedAppointment(nextVp, next, "VP_ADMIN");
  const startsAt = new Date("2027-03-10T15:00:00Z");
  const edition = await seedEdition(
    await seedEvent("inventiva", "Inventiva"),
    "inventiva-27",
    "Inventiva 2027",
    { startsAt },
  );
  await seedMacroeventDirector(director, next, edition, "LOGISTICA");
  const [source] = await listLogisticsSources(director);
  if (!source) throw Error("Falta Logística del macroevento");
  expect(source.termId).toBe(next);
  const spaceId = await addSpaceAs(actor(vp), "Auditorio sintético");
  const id = await requestSpaceAs(actor(director), {
    id: createId(),
    spaceId,
    sourceKind: source.kind,
    sourceId: source.id,
    startsAt,
    endsAt: new Date(+startsAt + 7200000),
    purpose: "Montaje sintético",
  });
  // ADR-195 regla 2: avisa y decide quien ejerce el cargo en el término vigente, no el de la edición.
  expect(await recipientsOf(`espacio-pedido:${id}`)).toEqual([vp]);
  await expect(decideSpaceAs(actor(nextVp), id, { decision: "APPROVED" })).rejects.toThrow(
    t("T-5088", { cargo: tLabels("T-444", APPOINTMENT_KINDS).VP_ADMIN }),
  );
  await decideSpaceAs(actor(vp), id, { decision: "APPROVED" });
  expect((await spaceBookingsFor(director))[0]).toMatchObject({
    status: "APPROVED",
    decidedById: vp,
  });
});

it("quien pidió retira o cancela, quien decide revoca con motivo, y la franja queda libre con su historia", async () => {
  const term = await seedTerm("2026-2"),
    committee = await seedCommittee("a8-libera");
  const vp = await seedMember("libera-vp@eafit.edu.co"),
    president = await seedMember("libera-presidencia@eafit.edu.co"),
    admin = await seedMember("libera-admin@eafit.edu.co"),
    dir = await seedMember("libera-logistica@eafit.edu.co"),
    other = await seedMember("libera-otra@eafit.edu.co");
  const vpSeat = await seedAppointment(vp, term, "VP_ADMIN");
  await seedAppointment(president, term, "PRESIDENT");
  await seedPermission(admin, "ADMIN");
  await seedCommitteeMembership(dir, committee, term, "LOGISTICA");
  const [source] = await listLogisticsSources(dir);
  if (!source) throw Error("Falta Logística");
  const spaceId = await addSpaceAs(actor(vp), "Sala de liberación");
  const ask = (startsAt = start, endsAt = end) =>
    requestSpaceAs(actor(dir), {
      id: createId(),
      spaceId,
      sourceKind: source.kind,
      sourceId: source.id,
      startsAt,
      endsAt,
      purpose: "Ensayo sintético",
    });
  const [stale, onlyRequester, ended, noteRequired] = tList("T-5209");
  const releases = async (id: string) =>
    (await getDb().select().from(auditLog).where(eq(auditLog.entityId, id))).filter(
      (row) => row.action === "inventory.space-released",
    );
  const booking = async (id: string) => (await spaceBookingsFor(vp)).find((row) => row.id === id);

  // Retirar una pendiente: solo quien pidió; sale de la Mesa, ya no se decide y la VP recibe aviso.
  const pending = await ask();
  await expect(withdrawSpaceAs(actor(other), pending)).rejects.toThrow(onlyRequester);
  await withdrawSpaceAs(actor(dir), pending);
  await withdrawSpaceAs(actor(dir), pending);
  expect(await releases(pending)).toHaveLength(1);
  expect((await spaceBookingsFor(vp, true)).map((row) => row.id)).not.toContain(pending);
  await expect(decideSpaceAs(actor(vp), pending, { decision: "APPROVED" })).rejects.toThrow(stale);
  await expect(cancelSpaceAs(actor(dir), pending)).rejects.toThrow(stale);
  expect(await recipientsOf(`espacio-liberado:${pending}`)).toEqual([vp]);

  // Cancelar una aprobada libera la franja y conserva la decisión.
  const approved = await ask();
  const waiting = await ask();
  await decideSpaceAs(actor(vp), approved, { decision: "APPROVED" });
  await expect(decideSpaceAs(actor(vp), waiting, { decision: "APPROVED" })).rejects.toThrow(
    t("T-5199"),
  );
  await expect(withdrawSpaceAs(actor(dir), approved)).rejects.toThrow(stale);
  await cancelSpaceAs(actor(dir), approved);
  await cancelSpaceAs(actor(dir), approved);
  expect(await releases(approved)).toHaveLength(1);
  expect(await booking(approved)).toMatchObject({
    status: "APPROVED",
    decidedById: vp,
    release: "CANCELLED",
    releasedById: dir,
  });
  expect(await recipientsOf(`espacio-liberado:${approved}`)).toEqual([vp]);
  await decideSpaceAs(actor(vp), waiting, { decision: "APPROVED" });

  // Revocar: lo decide la VP (no ADMIN), con motivo; quien pidió recibe el aviso con el motivo.
  const cargo = tLabels("T-444", APPOINTMENT_KINDS).VP_ADMIN;
  await expect(revokeSpaceAs(actor(admin), waiting, "Se cruzó con mantenimiento")).rejects.toThrow(
    t("T-5088", { cargo }),
  );
  await expect(revokeSpaceAs(actor(dir), waiting, "Se cruzó con mantenimiento")).rejects.toThrow(
    t("T-5088", { cargo }),
  );
  expect(() => revokeSpaceAs(actor(vp), waiting, " ")).toThrow(noteRequired);
  await revokeSpaceAs(actor(vp), waiting, "Se cruzó con mantenimiento");
  await revokeSpaceAs(actor(vp), waiting, "Se cruzó con mantenimiento");
  await expect(revokeSpaceAs(actor(vp), waiting, "Otro motivo")).rejects.toThrow(stale);
  expect(await releases(waiting)).toHaveLength(1);
  expect(await booking(waiting)).toMatchObject({
    status: "APPROVED",
    release: "REVOKED",
    releasedAs: "HOLDER",
    releaseNote: "Se cruzó con mantenimiento",
  });
  const [revoked] = (await notices()).filter(
    (notice) => notice.dedupeKey === `espacio-liberado:${waiting}`,
  );
  expect(revoked).toMatchObject({
    recipients: [{ personId: dir }],
    body: expect.stringContaining("Se cruzó con mantenimiento"),
  });
  const day = new Date("2026-09-14T05:00:00Z");
  expect(
    (await spaceCatalogFor(vp, day, new Date(+day + 7 * 86400000))).booked.map((row) => row.id),
  ).toEqual([]);

  // Sin designación vigente, quien pidió ya no cancela.
  const later = await ask(new Date(+end + 3600000), new Date(+end + 7200000));
  await decideSpaceAs(actor(vp), later, { decision: "APPROVED" });
  await getDb()
    .update(committeeRoleAssignment)
    .set({ endedAt: now })
    .where(eq(committeeRoleAssignment.personId, dir));
  await expect(cancelSpaceAs(actor(dir), later)).rejects.toThrow(onlyRequester);

  // Con la franja terminada ya no se cancela. Sin VP titular, revoca la Presidencia supliendo.
  vi.setSystemTime(new Date(+end + 7200000));
  await expect(cancelSpaceAs(actor(dir), later)).rejects.toThrow(ended);
  await getDb().delete(appointment).where(eq(appointment.id, vpSeat));
  await revokeSpaceAs(actor(president), later, "El evento no se hizo");
  expect((await spaceBookingsFor(president)).find((row) => row.id === later)).toMatchObject({
    release: "REVOKED",
    releasedAs: "PRESIDENCY",
    releasedById: president,
  });
});
