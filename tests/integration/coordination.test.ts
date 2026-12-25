import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { overlappingIds } from "@/app/_lib/calendar-grid";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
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
  cancelOccasionAs,
  reportConflictAs,
  reportedConflictsFor,
  resolveConflictAs,
  weeklyScheduleConflicts,
} from "@/modules/participation";
import { occasion, scheduleConflict } from "@/modules/participation/schema";
import {
  APPOINTMENT_KINDS,
  createBoardEventAs,
  listLogisticsSources,
  updateBoardEventAs,
} from "@/modules/people";
import { appointment, committeeRoleAssignment } from "@/modules/people/schema";
import { t, tLabels, tList } from "@/shared/copy";
import { APP_TIME_ZONE, utcToZonedInput } from "@/shared/lib/dates-pure";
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
import { actor } from "../factories/actor";
import { drainOutbox } from "../helpers/outbox";
import { auditRows, requestedNotices } from "../helpers/records";
import { truncateAll } from "./db";

const now = new Date("2026-09-16T14:00:00Z");
const start = new Date("2026-09-18T14:00:00Z");
const end = new Date("2026-09-18T15:00:00Z");
const day = "2026-09-14";
const attempts = "Las direcciones revisaron dos horarios sin acordar uno.";

const hoursAfter = (at: Date, hours: number) => new Date(+at + hours * 3_600_000);

/** El rechazo a quien no ejerce el cargo que decide. */
const onlyDecidedBy = (seat: "VP_ADMIN" | "VP_GH") =>
  t("T-5088", { cargo: tLabels("T-444", APPOINTMENT_KINDS)[seat] });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  await truncateAll();
});
afterEach(() => vi.useRealTimers());
afterAll(closeDb);

it("Logística pide sin concesión de bodega y la VP serializa el uso de un mismo espacio", async () => {
  const term = await seedTerm("2026-2");
  const committee = await seedCommittee("a8-sala");
  const vp = await seedMember("a8-vp@eafit.edu.co");
  const director = await seedMember("a8-log@eafit.edu.co");
  const other = await seedMember("a8-otro@eafit.edu.co");
  await seedAppointment(vp, term, "VP_ADMIN");
  await seedCommitteeMembership(director, committee, term, "LOGISTICA");
  const [source] = await listLogisticsSources(director);
  if (!source) throw new Error("Falta Logística");
  await expect(addSpaceAs(actor(other), "Sala de ensayo")).rejects.toThrow(
    onlyDecidedBy("VP_ADMIN"),
  );
  expect(() => addSpaceAs(actor(vp), "La valla")).toThrow(t("T-5200"));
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
  await expect(requestSpaceAs(actor(other), input)).rejects.toThrow(t("T-4206"));
  expect(await requestSpaceAs(actor(director), input)).toBe(input.id);
  expect(await requestSpaceAs(actor(director), input)).toBe(input.id);
  const second = await requestSpaceAs(actor(director), { ...input, id: createId() });
  const decisions = await Promise.allSettled(
    [input.id, second].map((id) => decideSpaceAs(actor(vp), id, { decision: "APPROVED" })),
  );
  expect(decisions.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  const rows = await spaceBookingsFor(director);
  const approved = rows.find((r) => r.status === "APPROVED");
  const pending = rows.find((r) => r.status === "PENDING");
  if (!approved || !pending) throw new Error("Faltan las dos solicitudes");
  await decideSpaceAs(actor(vp), approved.id, { decision: "APPROVED" });
  expect(() => decideSpaceAs(actor(vp), pending.id, { decision: "REJECTED" })).toThrow(t("T-5087"));
  await decideSpaceAs(actor(vp), pending.id, {
    decision: "REJECTED",
    note: "La sala ya está ocupada",
  });
  expect(await spaceBookingsFor(other)).toHaveLength(0);
  const next = await requestSpaceAs(actor(director), {
    ...input,
    id: createId(),
    startsAt: end,
    endsAt: hoursAfter(end, 1),
  });
  await decideSpaceAs(actor(vp), next, { decision: "APPROVED" });
  await setSpaceActiveAs(actor(vp), spaceId, false);
  await expect(requestSpaceAs(actor(director), { ...input, id: createId() })).rejects.toThrow(
    t("T-5200"),
  );
  expect((await spaceBookingsFor(director)).filter((r) => r.status === "APPROVED")).toHaveLength(2);
});

it("los cruces sin acuerdo van a GH entre macroeventos y a Administrativa con un comité", async () => {
  const term = await seedTerm("2026-2");
  const vp = await seedMember("agenda-adm@eafit.edu.co");
  const gh = await seedMember("agenda-gh@eafit.edu.co");
  const director = await seedMember("agenda-direccion@eafit.edu.co");
  const peer = await seedMember("agenda-par@eafit.edu.co");
  const outsider = await seedMember("agenda-otra@eafit.edu.co");
  await seedAppointment(vp, term, "VP_ADMIN");
  await seedAppointment(gh, term, "VP_GH");
  const editions = await Promise.all(
    ["inventiva", "dias-eafit"].map(async (slug) =>
      seedEdition(await seedEvent(slug, slug), `${slug}-26`, slug),
    ),
  );
  const [a, b] = editions;
  if (!a || !b) throw new Error("Faltan ediciones");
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
    endsAt: hoursAfter(end, 1),
  });
  const pairs = await weeklyScheduleConflicts(director, day);
  expect(pairs).toHaveLength(2);
  expect(await weeklyScheduleConflicts(outsider, day)).toHaveLength(0);
  for (const pair of pairs) {
    const isMacro = pair.firstTitle.includes("Plan") && pair.secondTitle.includes("Plan");
    expect(pair.seat).toBe(isMacro ? "VP_GH" : "VP_ADMIN");
    const report = { day, pairKey: pair.pairKey, attempts };
    await expect(reportConflictAs(actor(outsider), report)).rejects.toThrow(t("T-5198"));
    const results = await Promise.all([
      reportConflictAs(actor(director), report),
      reportConflictAs(actor(director), report),
    ]);
    const id = results[0];
    expect(results[1]).toBe(id);
    await expect(
      resolveConflictAs(actor(isMacro ? vp : gh), id, "Cambiar el horario"),
    ).rejects.toThrow(onlyDecidedBy(pair.seat));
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

const recipientsOf = async (dedupeKey: string) =>
  (await requestedNotices())
    .filter((notice) => notice.dedupeKey === dedupeKey)
    .flatMap((notice) => notice.recipients.map((r) => r.personId))
    .sort();

it("el espacio de una edición del semestre siguiente lo avisa y lo decide la VP del semestre vigente", async () => {
  const term = await seedTerm("2026-2");
  const next = await seedTerm("2027-1");
  const vp = await seedMember("a8-vp-vigente@eafit.edu.co");
  const nextVp = await seedMember("a8-vp-siguiente@eafit.edu.co");
  const director = await seedMember("a8-logistica-siguiente@eafit.edu.co");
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
  if (!source) throw new Error("Falta Logística del macroevento");
  expect(source.termId).toBe(next);
  const spaceId = await addSpaceAs(actor(vp), "Auditorio sintético");
  const id = await requestSpaceAs(actor(director), {
    id: createId(),
    spaceId,
    sourceKind: source.kind,
    sourceId: source.id,
    startsAt,
    endsAt: hoursAfter(startsAt, 2),
    purpose: "Montaje sintético",
  });
  // ADR-195: avisa y decide quien ejerce el cargo en el término vigente, no el de la edición.
  expect(await recipientsOf(`espacio-pedido:${id}`)).toEqual([vp]);
  await expect(decideSpaceAs(actor(nextVp), id, { decision: "APPROVED" })).rejects.toThrow(
    onlyDecidedBy("VP_ADMIN"),
  );
  await decideSpaceAs(actor(vp), id, { decision: "APPROVED" });
  expect((await spaceBookingsFor(director))[0]).toMatchObject({
    status: "APPROVED",
    decidedById: vp,
  });
});

it("quien pidió retira o cancela, quien decide revoca con motivo, y la franja queda libre con su historia", async () => {
  const term = await seedTerm("2026-2");
  const committee = await seedCommittee("a8-libera");
  const vp = await seedMember("libera-vp@eafit.edu.co");
  const president = await seedMember("libera-presidencia@eafit.edu.co");
  const admin = await seedMember("libera-admin@eafit.edu.co");
  const director = await seedMember("libera-logistica@eafit.edu.co");
  const other = await seedMember("libera-otra@eafit.edu.co");
  const vpSeat = await seedAppointment(vp, term, "VP_ADMIN");
  await seedAppointment(president, term, "PRESIDENT");
  await seedPermission(admin, "ADMIN");
  await seedCommitteeMembership(director, committee, term, "LOGISTICA");
  const [source] = await listLogisticsSources(director);
  if (!source) throw new Error("Falta Logística");
  const spaceId = await addSpaceAs(actor(vp), "Sala de liberación");
  const ask = (startsAt = start, endsAt = end) =>
    requestSpaceAs(actor(director), {
      id: createId(),
      spaceId,
      sourceKind: source.kind,
      sourceId: source.id,
      startsAt,
      endsAt,
      purpose: "Ensayo sintético",
    });
  const [stale, onlyRequester, ended, noteRequired] = tList("T-5209");
  const releases = (id: string) => auditRows("inventory.space-released", id);
  const booking = async (id: string) => (await spaceBookingsFor(vp)).find((row) => row.id === id);

  // Retirar una pendiente: solo quien pidió; sale de la Mesa, ya no se decide y la VP recibe aviso.
  const pending = await ask();
  await expect(withdrawSpaceAs(actor(other), pending)).rejects.toThrow(onlyRequester);
  await withdrawSpaceAs(actor(director), pending);
  await withdrawSpaceAs(actor(director), pending);
  expect(await releases(pending)).toHaveLength(1);
  expect((await spaceBookingsFor(vp, { pendingOnly: true })).map((row) => row.id)).not.toContain(
    pending,
  );
  await expect(decideSpaceAs(actor(vp), pending, { decision: "APPROVED" })).rejects.toThrow(stale);
  await expect(cancelSpaceAs(actor(director), pending)).rejects.toThrow(stale);
  expect(await recipientsOf(`espacio-liberado:${pending}`)).toEqual([vp]);

  // Cancelar una aprobada libera la franja y conserva la decisión.
  const approved = await ask();
  const waiting = await ask();
  await decideSpaceAs(actor(vp), approved, { decision: "APPROVED" });
  await expect(decideSpaceAs(actor(vp), waiting, { decision: "APPROVED" })).rejects.toThrow(
    t("T-5199"),
  );
  await expect(withdrawSpaceAs(actor(director), approved)).rejects.toThrow(stale);
  await cancelSpaceAs(actor(director), approved);
  await cancelSpaceAs(actor(director), approved);
  expect(await releases(approved)).toHaveLength(1);
  expect(await booking(approved)).toMatchObject({
    status: "APPROVED",
    decidedById: vp,
    release: "CANCELLED",
    releasedById: director,
  });
  expect(await recipientsOf(`espacio-liberado:${approved}`)).toEqual([vp]);
  await decideSpaceAs(actor(vp), waiting, { decision: "APPROVED" });

  // Revocar: lo decide la VP (no ADMIN), con motivo; quien pidió recibe el aviso con el motivo.
  await expect(revokeSpaceAs(actor(admin), waiting, "Se cruzó con mantenimiento")).rejects.toThrow(
    onlyDecidedBy("VP_ADMIN"),
  );
  await expect(
    revokeSpaceAs(actor(director), waiting, "Se cruzó con mantenimiento"),
  ).rejects.toThrow(onlyDecidedBy("VP_ADMIN"));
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
  const revoked = (await requestedNotices()).find(
    (notice) => notice.dedupeKey === `espacio-liberado:${waiting}`,
  );
  expect(revoked).toMatchObject({
    recipients: [{ personId: director }],
    body: expect.stringContaining("Se cruzó con mantenimiento"),
  });
  const weekStart = new Date("2026-09-14T05:00:00Z");
  expect(
    (await spaceCatalogFor(vp, weekStart, hoursAfter(weekStart, 7 * 24))).booked.map(
      (row) => row.id,
    ),
  ).toEqual([]);

  // Sin designación vigente, quien pidió ya no cancela.
  const later = await ask(hoursAfter(end, 1), hoursAfter(end, 2));
  await decideSpaceAs(actor(vp), later, { decision: "APPROVED" });
  await getDb()
    .update(committeeRoleAssignment)
    .set({ endedAt: now })
    .where(eq(committeeRoleAssignment.personId, director));
  await expect(cancelSpaceAs(actor(director), later)).rejects.toThrow(onlyRequester);

  // Con la franja terminada ya no se cancela. Sin VP titular, revoca la Presidencia supliendo.
  vi.setSystemTime(hoursAfter(end, 2));
  await expect(cancelSpaceAs(actor(director), later)).rejects.toThrow(ended);
  await getDb().delete(appointment).where(eq(appointment.id, vpSeat));
  await revokeSpaceAs(actor(president), later, "El evento no se hizo");
  expect((await spaceBookingsFor(president)).find((row) => row.id === later)).toMatchObject({
    release: "REVOKED",
    releasedAs: "PRESIDENCY",
    releasedById: president,
  });
});

/** Dos comités con su dirección y una actividad de cada uno a la misma hora. */
async function twoCommittees() {
  const term = await seedTerm("2026-2");
  const vp = await seedMember("cruce-vp@eafit.edu.co");
  const directorX = await seedMember("cruce-x@eafit.edu.co");
  const directorY = await seedMember("cruce-y@eafit.edu.co");
  await seedAppointment(vp, term, "VP_ADMIN");
  const committeeX = await seedCommittee("cruce-x");
  const committeeY = await seedCommittee("cruce-y");
  await seedCommitteeMembership(directorX, committeeX, term, "GENERAL");
  await seedCommitteeMembership(directorY, committeeY, term, "GENERAL");
  await seedOccasion(term, {
    committeeId: committeeX,
    title: "Plan X",
    startsAt: start,
    endsAt: end,
  });
  const occasionY = await seedOccasion(term, {
    committeeId: committeeY,
    title: "Plan Y",
    startsAt: start,
    endsAt: end,
  });
  return { term, vp, directorX, directorY, committeeX, occasionYId: occasionY.id };
}

it("un cruce pendiente se cierra solo al cancelarse o moverse una actividad, sale de la Mesa y avisa a las direcciones", async () => {
  const f = await twoCommittees();
  const [pair] = await weeklyScheduleConflicts(f.directorX, day);
  if (!pair) throw new Error("Falta el cruce");
  const id = await reportConflictAs(actor(f.directorX), { day, pairKey: pair.pairKey, attempts });
  expect((await reportedConflictsFor(f.vp, { pendingOnly: true })).map((r) => r.id)).toEqual([id]);
  await cancelOccasionAs(SYSTEM_ACTOR, f.occasionYId, "Se canceló la actividad");
  expect(await reportedConflictsFor(f.vp, { pendingOnly: true })).toEqual([]);
  const [closed] = await reportedConflictsFor(f.directorX);
  expect(closed).toMatchObject({ id, resolvedById: null, resolution: null });
  expect(closed?.resolvedAt).toBeInstanceOf(Date);
  expect(await recipientsOf(`cruce-cerrado:${id}`)).toEqual([f.directorX, f.directorY].sort());

  // Una reunión de la Junta que se mueve fuera de la franja también cierra el cruce.
  const meetingStart = hoursAfter(end, 3);
  const meetingEnd = hoursAfter(meetingStart, 1);
  await seedOccasion(f.term, {
    committeeId: f.committeeX,
    title: "Plan X de la tarde",
    startsAt: meetingStart,
    endsAt: meetingEnd,
  });
  const local = (at: Date) => utcToZonedInput(at, APP_TIME_ZONE);
  const meeting = await createBoardEventAs(actor(f.vp), {
    title: "Junta sintética",
    area: "VP_ADMIN",
    startsAt: local(meetingStart),
    endsAt: local(meetingEnd),
  });
  const withBoard = (await weeklyScheduleConflicts(f.vp, day)).find(
    (row) => row.firstRef === `j:${meeting.id}` || row.secondRef === `j:${meeting.id}`,
  );
  if (!withBoard) throw new Error("Falta el cruce con la Junta");
  const boardCase = await reportConflictAs(actor(f.vp), {
    day,
    pairKey: withBoard.pairKey,
    attempts,
  });
  await updateBoardEventAs(actor(f.vp), meeting.id, {
    title: "Junta sintética",
    area: "VP_ADMIN",
    startsAt: local(hoursAfter(meetingEnd, 1)),
    endsAt: local(hoursAfter(meetingEnd, 2)),
  });
  await drainOutbox();
  expect((await reportedConflictsFor(f.vp, { pendingOnly: true })).map((r) => r.id)).not.toContain(
    boardCase,
  );
  expect(await recipientsOf(`cruce-cerrado:${boardCase}`)).toEqual([f.vp]);
});

it("volver a reportar el par con otros intervalos reemplaza el pendiente y la resolución avisa a las dos direcciones", async () => {
  const f = await twoCommittees();
  const [first] = await weeklyScheduleConflicts(f.directorX, day);
  if (!first) throw new Error("Falta el cruce");
  const id = await reportConflictAs(actor(f.directorX), { day, pairKey: first.pairKey, attempts });
  // La actividad Y se corre media hora y sigue cruzándose: el par es el mismo, con otro intervalo.
  await getDb()
    .update(occasion)
    .set({ startsAt: hoursAfter(start, 0.5), endsAt: hoursAfter(end, 0.5) })
    .where(eq(occasion.id, f.occasionYId));
  const [moved] = await weeklyScheduleConflicts(f.directorY, day);
  if (!moved) throw new Error("Falta el cruce movido");
  expect(moved.pairKey).not.toBe(first.pairKey);
  const again = await reportConflictAs(actor(f.directorY), {
    day,
    pairKey: moved.pairKey,
    attempts: "Volvimos a intentarlo con la nueva hora.",
  });
  expect(again).toBe(id);
  const rows = await getDb().select().from(scheduleConflict);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    pairKey: moved.pairKey,
    attempts: "Volvimos a intentarlo con la nueva hora.",
    startsAt: hoursAfter(start, 0.5),
  });
  await resolveConflictAs(actor(f.vp), id, "Y se corre a la tarde.");
  expect(await recipientsOf(`cruce-resuelto:${id}`)).toEqual([f.directorX, f.directorY].sort());
});

it("una actividad sin hora de fin se cruza igual sin importar cuál de las dos sea, como en el Calendario", async () => {
  const middle = new Date((+start + +end) / 2);
  for (const at of [start, middle, end])
    for (const ownWithoutEnd of [true, false]) {
      await truncateAll();
      const term = await seedTerm("2026-2");
      const directorX = await seedMember("sin-fin-x@eafit.edu.co");
      const committeeX = await seedCommittee("sin-fin-x");
      const committeeY = await seedCommittee("sin-fin-y");
      await seedCommitteeMembership(directorX, committeeX, term, "GENERAL");
      const instant = await seedOccasion(term, {
        committeeId: ownWithoutEnd ? committeeX : committeeY,
        title: "Sin hora de fin",
        startsAt: at,
        endsAt: null,
      });
      const span = await seedOccasion(term, {
        committeeId: ownWithoutEnd ? committeeY : committeeX,
        title: "Con hora de fin",
        startsAt: start,
        endsAt: end,
      });
      const marked = overlappingIds([
        { id: instant.id, startsAt: at, endsAt: at },
        { id: span.id, startsAt: start, endsAt: end },
      ]);
      expect({
        at,
        ownWithoutEnd,
        pairs: (await weeklyScheduleConflicts(directorX, day)).length,
      }).toEqual({
        at,
        ownWithoutEnd,
        pairs: marked.size === 2 ? 1 : 0,
      });
    }
});
