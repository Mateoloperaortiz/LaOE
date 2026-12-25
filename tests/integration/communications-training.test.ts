import { afterAll, beforeEach, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import {
  communicationsTrainingFor,
  recordMarketingCheckinAs,
  recordTrainingAs,
} from "@/modules/comms";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedTerm,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);
const now = new Date("2026-09-13T15:00:00Z");
async function participants() {
  const term = await seedTerm("2026-2");
  const vp = await seedMember("vp-com@junta.example");
  await seedAppointment(vp, term, "VP_COMMUNICATIONS");
  const member = await seedMember("mentor-ccm@junta.example");
  const committee = await seedCommittee("formacion", "Comité");
  const marketing = await seedMember("mercadeo@junta.example");
  const director = await seedMember("macro@junta.example");
  const edition = await seedEdition(await seedEvent("dias-eafit", "DÍAS"), "edicion", "DÍAS");
  await seedMacroeventDirector(director, term, edition, "MERCADEO");
  await seedCommitteeMembership(marketing, committee, term, "MERCADEO");
  await seedWorkGroupMembership(
    await seedWorkGroup(term, "CCM", { kind: "WORK_COMMITTEE", code: "CCM" }),
    member,
  );
  return { vp, member, director, marketing };
}
it("solo la VP acredita los cinco talleres del año, cada participante ve su propio progreso", async () => {
  const { vp, member, director, marketing } = await participants();
  const overview = await communicationsTrainingFor(vp, now);
  expect(overview?.participants.map((row) => row.id).sort()).toEqual(
    [member, director, marketing].sort(),
  );
  const entry = { personId: director, workshop: 1, day: "2026-09-11" };
  await expect(recordTrainingAs({ personId: member, ip: null }, entry, now)).rejects.toThrow();
  await expect(
    recordTrainingAs({ personId: vp, ip: null }, { ...entry, workshop: 6 }, now),
  ).rejects.toThrow();
  await expect(
    recordTrainingAs({ personId: vp, ip: null }, { ...entry, day: "2026-09-14" }, now),
  ).rejects.toThrow();
  for (let i = 1; i <= 5; i++)
    await recordTrainingAs({ personId: vp, ip: null }, { ...entry, workshop: i }, now);
  await recordTrainingAs({ personId: vp, ip: null }, entry, now);
  const mine = await communicationsTrainingFor(director, now);
  expect(mine?.participants).toHaveLength(1);
  expect(mine?.participants[0]?.completed).toHaveLength(5);
  expect((await communicationsTrainingFor(marketing, now))?.participants[0]?.completed).toEqual([]);
});
it("los acuerdos quincenales solo los consultan la VP y la dirección de macroevento implicada", async () => {
  const { vp, member, director, marketing } = await participants();
  const entry = {
    personId: director,
    day: "2026-09-01",
    agreement: "Compartir las piezas del evento",
  };
  const actor = { personId: vp, ip: null };
  await expect(
    recordMarketingCheckinAs(actor, { ...entry, personId: marketing }, now),
  ).rejects.toThrow();
  await expect(
    recordMarketingCheckinAs({ personId: member, ip: null }, entry, now),
  ).rejects.toThrow();
  await expect(
    recordMarketingCheckinAs(actor, { ...entry, day: "2026-01-12" }, now),
  ).rejects.toThrow();
  await recordMarketingCheckinAs(actor, entry, now);
  await expect(
    recordMarketingCheckinAs(actor, { ...entry, agreement: "Otro" }, now),
  ).rejects.toThrow();
  expect((await communicationsTrainingFor(director, now))?.participants[0]?.meetings).toEqual([
    { day: entry.day, agreement: entry.agreement },
  ]);
  expect((await communicationsTrainingFor(member, now))?.participants[0]?.meetings).toEqual([]);
  expect(
    await communicationsTrainingFor(await seedMember("sin-cargo@junta.example"), now),
  ).toBeNull();
});
