import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { committeeMembership, person } from "@/modules/people/schema";
import { listLeaderScores, scoreCriterionAs } from "@/modules/permanence";
import { leaderScore } from "@/modules/permanence/schema";
import { t } from "@/shared/copy";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedMembership,
  seedPerson,
  seedRule,
  seedTerm,
} from "../factories";
import { writtenRows } from "../helpers/records";
import { truncateAll } from "./db";

// El líder puntúa a quien está vivo en su comité en el término de la tabla (ADR-122). Lo comprueba el
// comando, en su transacción: lo que declare quien llama no cuenta.

const names = { personName: "Persona Sintética", committeeName: "A3" };
const notInCommittee = t("T-776", { nombre: names.personName, comité: names.committeeName });

async function setup() {
  const previous = await seedTerm("2024-1");
  const termId = await seedTerm();
  const a3 = await seedCommittee("a3");
  const pixel = await seedCommittee("pixel");
  const ruleId = await seedRule(termId, "convivencia", {
    committeeId: a3,
    computation: "LEADER_SCORE",
    weight: 5,
    params: { mandatory: true },
  });
  /** El líder le pone 5 en ese criterio a la persona. */
  const score = (personId: string, context = names) =>
    scoreCriterionAs(
      SYSTEM_ACTOR,
      { termId, scope: "COMMITTEE", committeeId: a3 },
      { ruleId, personId, value: 5, note: "" },
      context,
    );
  return { previous, termId, a3, pixel, score };
}

/** Lo que hay escrito: lo que no cambia si algo se rechaza. */
async function written() {
  const rows = await getDb().select({ id: leaderScore.ruleId }).from(leaderScore);
  return { scores: rows.length, ...(await writtenRows()) };
}

describe("el puntaje del líder comprueba que la persona sea de su comité", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("a una persona de otro comité no la puntúa, declare lo que declare quien llama, y no escribe nada", async () => {
    const f = await setup();
    const outsider = await seedMember("otro.comite@eafit.edu.co");
    await seedCommitteeMembership(outsider, f.pixel, f.termId);
    const before = await written();

    // El comando no recibe `inCommittee`: si llega de más, no le cree.
    const declared = { ...names, inCommittee: true };
    await expect(f.score(outsider, declared)).rejects.toThrow(notInCommittee);

    expect(await written()).toEqual(before);
  });

  it("a quien ya salió del comité tampoco", async () => {
    const f = await setup();
    const gone = await seedMember("salio.comite@eafit.edu.co");
    const membershipId = await seedCommitteeMembership(gone, f.a3, f.termId);
    await getDb()
      .update(committeeMembership)
      .set({ leftAt: new Date("2026-03-01T15:00:00Z") })
      .where(eq(committeeMembership.id, membershipId));

    await expect(f.score(gone)).rejects.toThrow(notInCommittee);

    expect(await listLeaderScores(f.termId, f.a3)).toEqual([]);
  });

  it("a quien fue anonimizado tampoco, aunque su pertenencia siga abierta: la regla es la del roster", async () => {
    const f = await setup();
    const erased = await seedMember("anonimizado.comite@eafit.edu.co");
    await seedCommitteeMembership(erased, f.a3, f.termId);
    await getDb()
      .update(person)
      .set({ anonymizedAt: new Date("2026-03-01T15:00:00Z") })
      .where(eq(person.id, erased));

    await expect(f.score(erased)).rejects.toThrow(notInCommittee);

    expect(await listLeaderScores(f.termId, f.a3)).toEqual([]);
  });

  it("a quien tiene la membresía fuera del directorio, con la pertenencia todavía abierta, tampoco", async () => {
    const f = await setup();
    // La tercera condición del roster (ADR-122): el estado de la membresía es del directorio. La
    // membresía es la que deja una baja; la pertenencia abierta, que la baja cierra, es lo que la
    // prueba deja a propósito.
    const inactive = await seedPerson("inactivo.comite@eafit.edu.co", { stage: "ALUMNI" });
    await seedMembership(inactive, f.termId, "INACTIVE");
    await seedCommitteeMembership(inactive, f.a3, f.termId);

    await expect(f.score(inactive)).rejects.toThrow(notInCommittee);

    expect(await listLeaderScores(f.termId, f.a3)).toEqual([]);
  });

  it("a quien estuvo en el comité en otro término tampoco", async () => {
    const f = await setup();
    const formerMember = await seedMember("antes.comite@eafit.edu.co");
    await seedCommitteeMembership(formerMember, f.a3, f.previous);

    await expect(f.score(formerMember)).rejects.toThrow(notInCommittee);

    expect(await listLeaderScores(f.termId, f.a3)).toEqual([]);
  });

  it("a quien está vivo en el comité en el término de la tabla, el puntaje entra", async () => {
    const f = await setup();
    const member = await seedMember("miembro.comite@eafit.edu.co");
    await seedCommitteeMembership(member, f.a3, f.termId);

    await f.score(member);

    expect(await listLeaderScores(f.termId, f.a3)).toMatchObject([{ personId: member, value: 5 }]);
  });
});
