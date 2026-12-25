import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  assignCompanionAs,
  listCommitteeLog,
  listCompanions,
  saveCapEntryAs,
  saveTemplateAs,
  templateQuestions,
} from "@/modules/permanence";
import { followUpEntry } from "@/modules/permanence/schema";
import { tList } from "@/shared/copy";
import {
  seedCommittee,
  seedMember,
  seedTerm,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { seedAppointee } from "../factories/appointee";
import { truncateAll } from "./db";

// La bitácora del CAP (ADR-197): la Presidencia asigna un acompañante del CAP a cada comité; el
// acompañante (o la Presidencia) guarda el plan del mes y una nota por reunión, con las preguntas
// de plantillas que la Presidencia cambia sin código. Lo escrito guarda las preguntas como estaban.

const rejections = tList("T-5129");

async function setup() {
  const termId = await seedTerm();
  const committeeId = await seedCommittee("pixel", "PIXEL");
  const presidentId = await seedAppointee("presidencia.cap@eafit.edu.co", termId, "PRESIDENT");
  const capGroupId = await seedWorkGroup(termId, "CAP", {
    kind: "WORK_COMMITTEE",
    code: "CAP",
    leaderPersonId: presidentId,
  });
  const companionId = await seedMember("acompanante.cap@eafit.edu.co");
  await seedWorkGroupMembership(capGroupId, companionId);
  const otherCapId = await seedMember("otro.cap@eafit.edu.co");
  await seedWorkGroupMembership(capGroupId, otherCapId);
  const outsiderId = await seedMember("fuera.cap@eafit.edu.co");
  return {
    termId,
    committeeId,
    president: { personId: presidentId, ip: null },
    companion: { personId: companionId, ip: null },
    otherCap: { personId: otherCapId, ip: null },
    companionId,
    outsiderId,
  };
}

describe("los acompañantes del CAP", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("los asigna la Presidencia, y solo entre quienes están en el CAP", async () => {
    const f = await setup();

    await expect(assignCompanionAs(f.companion, f.committeeId, f.companionId)).rejects.toThrow(
      rejections[0],
    );
    await expect(assignCompanionAs(f.president, f.committeeId, f.outsiderId)).rejects.toThrow(
      rejections[1],
    );

    await assignCompanionAs(f.president, f.committeeId, f.companionId);
    expect((await listCompanions(f.termId)).get(f.committeeId)).toBe(f.companionId);

    await assignCompanionAs(f.president, f.committeeId, null);
    expect((await listCompanions(f.termId)).has(f.committeeId)).toBe(false);
  });
});

describe("la bitácora de un comité", () => {
  beforeEach(truncateAll);
  afterEach(() => vi.useRealTimers());
  afterAll(() => closeDb());

  it("el acompañante guarda el plan del mes, uno por mes, con las preguntas como estaban", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Las 23:59 del último día de noviembre en Bogotá: en UTC ya es diciembre.
    vi.setSystemTime(new Date("2026-12-01T04:59:00Z"));
    const f = await setup();
    await assignCompanionAs(f.president, f.committeeId, f.companionId);
    const questions = await templateQuestions("CAP_PLAN");
    expect(questions).toEqual(tList("T-5124"));

    await expect(
      saveCapEntryAs(f.otherCap, { committeeId: f.committeeId, kind: "CAP_PLAN", answers: ["x"] }),
    ).rejects.toThrow(rejections[2]);
    await expect(
      saveCapEntryAs(f.companion, {
        committeeId: f.committeeId,
        kind: "CAP_PLAN",
        answers: ["", " "],
      }),
    ).rejects.toThrow(rejections[3]);

    const { id } = await saveCapEntryAs(f.companion, {
      committeeId: f.committeeId,
      kind: "CAP_PLAN",
      answers: ["Cerrar la convocatoria"],
    });
    // Cambiar la plantilla no cambia lo ya escrito; guardar el plan otra vez lo reemplaza.
    await saveTemplateAs(f.president, { kind: "CAP_PLAN", questions: ["¿Qué sigue?"] });
    const again = await saveCapEntryAs(f.companion, {
      committeeId: f.committeeId,
      kind: "CAP_PLAN",
      answers: ["Abrir la convocatoria"],
    });
    expect(again.id).toBe(id);
    const [plan] = await getDb().select().from(followUpEntry).where(eq(followUpEntry.id, id));
    expect(plan).toMatchObject({ month: "2026-11", committeeId: f.committeeId });
    expect(plan?.answers).toEqual([{ question: "¿Qué sigue?", answer: "Abrir la convocatoria" }]);

    vi.setSystemTime(new Date("2026-12-01T05:00:00Z"));
    const next = await saveCapEntryAs(f.companion, {
      committeeId: f.committeeId,
      kind: "CAP_PLAN",
      answers: ["Cerrar el semestre"],
    });
    expect(next.id).not.toBe(id);
  });

  it("las notas de reunión se suman, y la Presidencia también escribe", async () => {
    const f = await setup();
    await assignCompanionAs(f.president, f.committeeId, f.companionId);

    await saveCapEntryAs(f.companion, {
      committeeId: f.committeeId,
      kind: "CAP_MEETING",
      occurredOn: "2026-11-10",
      answers: ["Ya tienen el aval del evento"],
    });
    await saveCapEntryAs(f.president, {
      committeeId: f.committeeId,
      kind: "CAP_MEETING",
      occurredOn: "2026-11-12",
      answers: ["", "La mesa se organizó bien"],
    });

    const log = await listCommitteeLog(f.committeeId);
    expect(log.map((entry) => entry.occurredOn)).toEqual(["2026-11-12", "2026-11-10"]);
    expect(log[0]?.answers[1]).toEqual({
      question: tList("T-5125")[1],
      answer: "La mesa se organizó bien",
    });
  });

  it("solo la Presidencia cambia las preguntas", async () => {
    const f = await setup();

    await expect(
      saveTemplateAs(f.companion, { kind: "CAP_MEETING", questions: ["¿Algo más?"] }),
    ).rejects.toThrow(rejections[0]);
    await saveTemplateAs(f.president, { kind: "CAP_MEETING", questions: ["¿Algo más?"] });
    expect(await templateQuestions("CAP_MEETING")).toEqual(["¿Algo más?"]);
  });
});
