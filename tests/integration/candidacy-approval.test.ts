import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  APPOINTMENT_KINDS,
  decideCandidacyAs,
  myCandidacies,
  pendingCandidacies,
  requestCandidacyAs,
  setCommitteeMembershipsAs,
} from "@/modules/people";
import { candidacyApproval, person } from "@/modules/people/schema";
import { nextTermCode } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import {
  currentTermCode,
  seedAppointment,
  seedCommittee,
  seedMember,
  seedTerm,
} from "../factories";
import { seedAppointee } from "../factories/appointee";
import { ghActor } from "../helpers/gh";
import { outboxRows } from "../helpers/records";
import { truncateAll } from "./db";

async function setup() {
  const termId = await seedTerm();
  const committeeId = await seedCommittee("teatro", "Teatro");
  const personId = await seedMember("postulante@eafit.edu.co");
  const actor = { personId, ip: null };
  const input = { termId, committeeId, roleCode: "LOGISTICA" };
  return { actor, input };
}

describe("aval de postulación a la mesa", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);
  it("la decisión de GH habilita solo el cargo, el comité y el semestre solicitados", async () => {
    const { actor, input } = await setup();
    const gh = await ghActor();
    const request = () => requestCandidacyAs(actor, input);
    const [candidacy, repeated] = await Promise.all([request(), request()]);
    expect(candidacy.id).toBe(repeated.id);
    const appoint = (committeeId: string, roleCode: string) =>
      setCommitteeMembershipsAs(
        SYSTEM_ACTOR,
        actor.personId,
        input.termId,
        [{ committeeId, roles: [{ roleCode, coDirector: false }] }],
        { reason: "Excepción administrativa" },
      );
    const newMemberError = t("T-2282", { motivos: tList("T-2281")[2] });
    const vpGhOnly = t("T-5088", { cargo: tLabels("T-444", APPOINTMENT_KINDS).VP_GH });
    expect((await pendingCandidacies()).map((r) => r.id)).toContain(candidacy.id);
    await expect(appoint(input.committeeId, "LOGISTICA")).rejects.toThrow(newMemberError);
    await expect(decideCandidacyAs(actor, candidacy.id, { decision: "APPROVED" })).rejects.toThrow(
      vpGhOnly,
    );
    await expect(
      decideCandidacyAs(gh, candidacy.id, { decision: "REJECTED", note: " " }),
    ).rejects.toThrow(t("T-5087"));
    await decideCandidacyAs(gh, candidacy.id, { decision: "APPROVED" });
    await expect(appoint(input.committeeId, "LOGISTICA")).resolves.toBeUndefined();
    await expect(appoint(input.committeeId, "GENERAL")).rejects.toThrow(newMemberError);
    const other = await seedCommittee("cine", "Cine");
    await expect(appoint(other, "LOGISTICA")).rejects.toThrow(newMemberError);
    const [row] = await getDb()
      .select()
      .from(candidacyApproval)
      .where(eq(candidacyApproval.id, candidacy.id));
    expect(row).toMatchObject({
      status: "APPROVED",
      decidedById: gh.personId,
      decidedAs: "HOLDER",
    });
    const [decider] = await getDb()
      .select({ fullName: person.fullName })
      .from(person)
      .where(eq(person.id, gh.personId));
    expect((await myCandidacies(actor.personId)).history[0]).toMatchObject({
      status: "APPROVED",
      decidedByName: decider?.fullName,
      decidedAs: "HOLDER",
    });
    const notices = await outboxRows("notification.requested");
    expect(notices.map((row) => row.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recipients: [{ personId: gh.personId }],
          dedupeKey: `postulacion-pedida:${candidacy.id}`,
        }),
        expect.objectContaining({
          recipients: [{ personId: actor.personId }],
          dedupeKey: `postulacion-decidida:${candidacy.id}`,
        }),
      ]),
    );
  });
  it("la Presidencia suple la vacante y una postulación rechazada puede presentarse de nuevo", async () => {
    const { actor, input } = await setup();
    const president = await seedAppointee(
      "presidencia.prueba@eafit.edu.co",
      input.termId,
      "PRESIDENT",
    );
    const { id } = await requestCandidacyAs(actor, input);
    await decideCandidacyAs({ personId: president, ip: null }, id, {
      decision: "REJECTED",
      note: "Revisar la postulación",
    });
    await expect(
      decideCandidacyAs({ personId: president, ip: null }, id, { decision: "APPROVED" }),
    ).rejects.toThrow(t("T-2296"));
    expect((await myCandidacies(actor.personId)).history[0]).toMatchObject({
      decidedAs: "PRESIDENCY",
      decisionNote: "Revisar la postulación",
    });
    expect((await requestCandidacyAs(actor, input)).id).not.toBe(id);
  });
  it("una postulación pendiente al terminar su semestre se lee vencida, sale de la Mesa y no admite decisión", async () => {
    const { actor, input } = await setup();
    const gh = await ghActor();
    const { id } = await requestCandidacyAs(actor, input);
    const next = nextTermCode(currentTermCode());
    const nextTerm = await seedTerm(next);
    await seedAppointment(gh.personId, nextTerm, "VP_GH");
    const [year, semester] = next.split("-");
    const later = new Date(`${year}-${semester === "1" ? "01" : "07"}-20T15:00:00Z`);
    expect((await myCandidacies(actor.personId)).history[0]).toMatchObject({
      id,
      status: "PENDING",
      expired: false,
    });
    expect((await myCandidacies(actor.personId, later)).history[0]).toMatchObject({
      id,
      status: "PENDING",
      expired: true,
    });
    expect((await pendingCandidacies(later)).map((row) => row.id)).not.toContain(id);
    await expect(decideCandidacyAs(gh, id, { decision: "APPROVED" }, later)).rejects.toThrow(
      tList("T-5205")[1],
    );
  });
});
