import { afterAll, beforeEach, expect, it } from "vitest";
import { ZodError } from "zod";
import { closeDb } from "@/db/client";
import { marketingTrainingFor, recordMarketingMeetingAs, recordTrainingAs } from "@/modules/comms";
import { t } from "@/shared/copy";
import {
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
import { seedAppointee } from "../factories/appointee";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);
const now = new Date("2026-09-13T15:00:00Z");
async function participants() {
  const term = await seedTerm("2026-2");
  const vp = await seedAppointee("vp-com@junta.example", term, "VP_COMMUNICATIONS");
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
  const overview = await marketingTrainingFor(vp, now);
  expect(overview?.participants.map((row) => row.id).sort()).toEqual(
    [member, director, marketing].sort(),
  );
  const entry = { personId: director, workshop: 1, day: "2026-09-11" };
  const actor = { personId: vp, ip: null };
  await expect(recordTrainingAs({ personId: member, ip: null }, entry, now)).rejects.toThrow(
    t("T-032"),
  );
  await expect(recordTrainingAs(actor, { ...entry, workshop: 6 }, now)).rejects.toThrow(ZodError);
  await expect(recordTrainingAs(actor, { ...entry, day: "2026-09-14" }, now)).rejects.toThrow(
    t("T-5868"),
  );
  for (let i = 1; i <= 5; i++) await recordTrainingAs(actor, { ...entry, workshop: i }, now);
  await recordTrainingAs(actor, entry, now);
  const mine = await marketingTrainingFor(director, now);
  expect(mine?.participants).toHaveLength(1);
  expect(mine?.participants[0]?.completed).toHaveLength(5);
  expect((await marketingTrainingFor(marketing, now))?.participants[0]?.completed).toEqual([]);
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
    recordMarketingMeetingAs(actor, { ...entry, personId: marketing }, now),
  ).rejects.toThrow(t("T-032"));
  await expect(
    recordMarketingMeetingAs({ personId: member, ip: null }, entry, now),
  ).rejects.toThrow(t("T-032"));
  await expect(
    recordMarketingMeetingAs(actor, { ...entry, day: "2026-01-12" }, now),
  ).rejects.toThrow(t("T-5868"));
  await recordMarketingMeetingAs(actor, entry, now);
  await expect(
    recordMarketingMeetingAs(actor, { ...entry, agreement: "Otro" }, now),
  ).rejects.toThrow(t("T-5869"));
  const agreed = [{ day: entry.day, agreement: entry.agreement }];
  const asVp = await marketingTrainingFor(vp, now);
  expect(asVp?.participants.find((row) => row.id === director)?.meetings).toEqual(agreed);
  expect((await marketingTrainingFor(director, now))?.participants[0]?.meetings).toEqual(agreed);
  expect((await marketingTrainingFor(member, now))?.participants[0]?.meetings).toEqual([]);
  expect(await marketingTrainingFor(await seedMember("sin-cargo@junta.example"), now)).toBeNull();
});
