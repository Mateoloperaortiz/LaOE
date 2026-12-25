import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { macroeventRoleCodes } from "@/modules/events/domain/macroevents-pure";
import { removeAppointment } from "@/modules/people/domain/appointments";
import {
  decideMacroeventReactivationAs,
  getMacroeventGovernance,
  proposeMacroeventReactivationAs,
  recordMacroeventElectionAs,
  reviewMacroeventAs,
} from "@/modules/people/domain/macroevent-governance";
import { electionRecordSchema } from "@/modules/people/domain/macroevent-governance-pure";
import { addMacroeventDirector } from "@/modules/people/domain/macroevent-seats";
import { membership } from "@/modules/people/schema";
import { loadTermFacts } from "@/modules/permanence/domain/facts";
import { recomputeSnapshots } from "@/modules/permanence/domain/snapshots";
import { term } from "@/modules/terms/schema";
import { t } from "@/shared/copy";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedEdition,
  seedEvent,
  seedMember,
  seedTerm,
} from "../factories";
import { auditRows } from "../helpers/records";
import { truncateAll } from "./db";

const evidence = electionRecordSchema.parse({
  origin: "ELECTED",
  minutes: "Acta de prueba",
  requirementsChecked: true,
  lateCandidacy: false,
  qualifiedPermission: "",
  experience: "VERIFIED",
  generalFacultyChecked: true,
  compositionChecked: true,
  extraordinary: false,
  workPlan: "",
});
async function setup() {
  const termId = await seedTerm("2026-2");
  const eventId = await seedEvent("inventiva", "Inventiva");
  const editionId = await seedEdition(eventId, "2026", "Edición de prueba", {
    startsAt: new Date("2026-09-01T15:00:00Z"),
  });
  const add = async (roleCode: "GENERAL" | "LOGISTICA", coDirector = false) => {
    const personId = await seedMember(`${roleCode.toLowerCase()}-${coDirector}@example.com`);
    return runCommand(SYSTEM_ACTOR, (ctx) =>
      addMacroeventDirector(ctx, { termId, editionId, personId, roleCode, coDirector }),
    );
  };
  const review = () =>
    reviewMacroeventAs(SYSTEM_ACTOR, {
      eventId,
      year: 2026,
      assemblyOn: "2026-09-02",
      minutes: "Acta del corte de prueba",
      afterElections: true,
    });
  return { eventId, editionId, add, review };
}
describe("normativa actualizada en la base", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);
  it("carga las dos políticas por semestre y no recalcula un cierre anterior", async () => {
    const previous = await seedTerm("2026-1");
    const current = await seedTerm("2026-2");
    expect((await loadTermFacts(previous))?.config.probationMargins.active).toBe(20);
    expect((await loadTermFacts(current))?.config.probationMargins.active).toBe(10);
    const committeeId = await seedCommittee("a3", "A3");
    const personId = await seedMember("cerrada@example.com", { entryTermCode: "2026-1" });
    await seedCommitteeMembership(personId, committeeId, previous);
    expect(await recomputeSnapshots(previous)).toBe(1);
    await getDb()
      .update(term)
      .set({ permanenceClosedAt: new Date("2026-06-30T12:00:00Z") })
      .where(eq(term.id, previous));
    expect(await recomputeSnapshots(previous)).toBe(0);
  });
  it("exige verificar todos los nombramientos y conserva el corte aunque después cambie la mesa", async () => {
    const { eventId, add, review, editionId } = await setup();
    const general = await add("GENERAL");
    const logistics = await add("LOGISTICA");
    await expect(review()).rejects.toThrow(t("T-4804"));
    await recordMacroeventElectionAs(SYSTEM_ACTOR, eventId, general.id, evidence);
    await recordMacroeventElectionAs(SYSTEM_ACTOR, eventId, logistics.id, evidence);
    expect((await review()).status).toBe("ENABLED");
    await runCommand(SYSTEM_ACTOR, (ctx) => removeAppointment(ctx, logistics.id, { editionId }));
    const state = await getMacroeventGovernance(eventId, 2026);
    expect(state.viability.status).toBe("DISABLED");
    expect(state.review?.status).toBe("ENABLED");
    expect(state.review?.electedRoles).toHaveLength(2);
    await expect(review()).rejects.toThrow(t("T-4805"));
  });
  it("un cambio en la codirección invalida la constancia de la candidatura conjunta", async () => {
    const { eventId, add } = await setup();
    const general = await add("GENERAL");
    await recordMacroeventElectionAs(SYSTEM_ACTOR, eventId, general.id, evidence);
    expect((await getMacroeventGovernance(eventId, 2026)).viability.unverified).toBe(0);
    await add("GENERAL", true);
    expect((await getMacroeventGovernance(eventId, 2026)).viability.unverified).toBe(2);
  });
  it("no permite clasificar el nombramiento desde otro evento ni omitir el permiso tardío", async () => {
    const { eventId, add } = await setup();
    const general = await add("GENERAL");
    const otherEventId = await seedEvent("enfemenino", "EnFemenino");
    await expect(
      recordMacroeventElectionAs(SYSTEM_ACTOR, otherEventId, general.id, evidence),
    ).rejects.toThrow(t("T-2353"));
    await expect(
      recordMacroeventElectionAs(SYSTEM_ACTOR, eventId, general.id, {
        ...evidence,
        lateCandidacy: true,
      }),
    ).rejects.toThrow(t("T-4802"));
    expect((await getMacroeventGovernance(eventId, 2026)).viability.unverified).toBe(1);
  });
  it("reactiva solo con mesa completa vigente, aprobación y aviso; conserva propuesta y auditoría", async () => {
    const { eventId, review } = await setup();
    expect((await review()).status).toBe("DISABLED");
    const roster = [];
    for (const [i, roleCode] of macroeventRoleCodes("inventiva").entries())
      roster.push({ roleCode, personId: await seedMember(`reactivacion-${i}@example.com`) });
    const input = {
      eventId,
      year: 2027,
      submittedOn: "2026-10-01",
      electionSession: "Jornadas de elección de prueba",
      mission: "Misión de prueba completa",
      workPlan: "Plan de trabajo de prueba",
      roster,
    };
    await expect(
      proposeMacroeventReactivationAs(SYSTEM_ACTOR, { ...input, roster: roster.slice(0, 2) }),
    ).rejects.toThrow(t("T-4806"));
    const proposal = await proposeMacroeventReactivationAs(SYSTEM_ACTOR, input);
    await expect(proposeMacroeventReactivationAs(SYSTEM_ACTOR, input)).rejects.toThrow(t("T-4808"));
    const approval = {
      eventId,
      proposalId: proposal.id,
      approved: true,
      decisionMinutes: "Acta de Junta",
      assemblyNotice: "Comunicación a Asamblea",
    };
    await expect(
      decideMacroeventReactivationAs(SYSTEM_ACTOR, { ...approval, assemblyNotice: "" }),
    ).rejects.toMatchObject({ issues: [{ path: ["assemblyNotice"] }] });
    const rosterPersonId = roster[0]?.personId;
    if (!rosterPersonId) throw new Error("Falta integrante de prueba");
    await getDb()
      .update(membership)
      .set({ status: "ON_LEAVE" })
      .where(eq(membership.personId, rosterPersonId));
    await expect(decideMacroeventReactivationAs(SYSTEM_ACTOR, approval)).rejects.toThrow(
      t("T-4809"),
    );
    expect((await getMacroeventGovernance(eventId, 2027)).approved).toBe(false);
    await getDb()
      .update(membership)
      .set({ status: "ACTIVE" })
      .where(eq(membership.personId, rosterPersonId));
    await decideMacroeventReactivationAs(SYSTEM_ACTOR, approval);
    expect((await getMacroeventGovernance(eventId, 2027)).approved).toBe(true);
    expect(await auditRows("macroevent.reactivation_decided")).toHaveLength(1);
    await expect(
      decideMacroeventReactivationAs(SYSTEM_ACTOR, {
        ...approval,
        approved: false,
        decisionMinutes: "Otra acta de Junta",
        assemblyNotice: "Otra comunicación",
      }),
    ).rejects.toThrow(t("T-4808"));
  });
});
