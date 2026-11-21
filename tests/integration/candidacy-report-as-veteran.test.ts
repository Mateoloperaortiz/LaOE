import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  decideCandidacyAs,
  myCandidacies,
  requestCandidacyAs,
  setCommitteeMembershipsAs,
} from "@/modules/people";
import { leadershipContext } from "@/modules/people/domain/inhabilities";
import {
  applyRosterImportAs,
  createRosterPreviewAs,
  getRosterPreview,
} from "@/modules/people/domain/roster";
import { committeeRoleAssignment, membership, person } from "@/modules/people/schema";
import { loadPeopleFacts, loadTermFacts } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import {
  currentTermCode,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedMembershipTerm,
  seedTerm,
} from "../factories";
import { copyPattern } from "../helpers/copy";
import { ghActor } from "../helpers/gh";
import { truncateAll } from "./db";

// «Reportar como activo» deja de eximir del aval de postulación (ADR-209, que enmienda la regla 1 de
// ADR-198, la regla 11 de ADR-060 y la regla 4 de ADR-121): para un cargo de mesa es nuevo quien
// ingresó en el semestre o retoma como nuevo, aunque GH lo reporte como activo. Para la permanencia
// la marca sigue valiendo igual.

const admin = { personId: null, ip: null };
const newMember = tList("T-2281")[2] ?? "";
const HEADER = "NOMBRE;APELLIDO;CORREO;CELULAR;PREGRADO;COMITES;ENTRADA A LA OE;ESTADO;CARGO";

function csv(lines: string[]): Uint8Array {
  return new TextEncoder().encode(`﻿${[HEADER, ...lines].join("\r\n")}\r\n`);
}

async function preview(actorId: string, termId: string, bytes: Uint8Array) {
  const { jobId } = await createRosterPreviewAs(
    { personId: actorId, ip: null },
    { filename: "roster.csv", contentType: "text/csv", bytes, termId },
  );
  const result = await getRosterPreview(jobId);
  if (!result) throw new Error("sin vista previa");
  return result;
}

function previousTermCode(): string {
  const code = currentTermCode();
  const year = Number(code.slice(0, 4));
  return code.endsWith("-2") ? `${year}-1` : `${year - 1}-2`;
}

async function permanenceIsNew(termId: string, personId: string) {
  const facts = await loadTermFacts(termId);
  if (!facts) throw new Error("sin hechos");
  const [row] = await loadPeopleFacts(facts, [personId]);
  return row?.isNew;
}

describe("«reportar como activo» frente al aval de postulación", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("quien ingresó en el semestre y GH reporta como activo necesita el aval para un cargo de mesa y lo pide desde Mi OE; la permanencia lo sigue midiendo como activo", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const personId = await seedMember("fundadora@eafit.edu.co");
    await seedCommitteeMembership(personId, a3, termId);
    await seedMembershipTerm(personId, termId, false, { reportAsVeteran: true });
    const appoint = (override?: { reason: string }) =>
      setCommitteeMembershipsAs(
        admin,
        personId,
        termId,
        [{ committeeId: a3, roles: [{ roleCode: "LOGISTICA", coDirector: false }] }],
        override,
      );

    expect((await leadershipContext(getDb(), personId, termId)).isNew).toBe(true);
    expect(await permanenceIsNew(termId, personId)).toBe(false);
    // ADMIN no lo nombra, ni con motivo de excepción: el aval es de la VP de Gestión Humana.
    await expect(appoint()).rejects.toThrow(t("T-2282", { motivos: newMember }));
    await expect(appoint({ reason: "Mesa de un comité nuevo" })).rejects.toThrow(
      t("T-2282", { motivos: newMember }),
    );
    // Lo pide desde Mi OE y la VP de GH lo decide.
    const mine = await myCandidacies(personId);
    expect(mine.roles.map((role) => role.code)).toContain("LOGISTICA");
    const request = await requestCandidacyAs(
      { personId, ip: null },
      { termId, committeeId: a3, roleCode: "LOGISTICA" },
    );
    await decideCandidacyAs(await ghActor(), request.id, { decision: "APPROVED" });
    await appoint();
    const roles = await getDb()
      .select({ roleCode: committeeRoleAssignment.roleCode })
      .from(committeeRoleAssignment)
      .where(eq(committeeRoleAssignment.personId, personId));
    expect(roles.map((row) => row.roleCode)).toContain("LOGISTICA");
    // La condición y el umbral de la permanencia no cambian.
    expect(await permanenceIsNew(termId, personId)).toBe(false);
  });

  it("los cargos que ya se ejercen se conservan al editar; uno nuevo pide el aval", async () => {
    const termId = await seedTerm();
    const a3 = await seedCommittee("a3", "A3");
    const personId = await seedMember("mesa@eafit.edu.co");
    await seedMembershipTerm(personId, termId, false, { reportAsVeteran: true });
    await seedCommitteeMembership(personId, a3, termId, "LOGISTICA");
    await setCommitteeMembershipsAs(admin, personId, termId, [
      { committeeId: a3, roles: [{ roleCode: "LOGISTICA", coDirector: false }] },
    ]);
    await expect(
      setCommitteeMembershipsAs(admin, personId, termId, [
        {
          committeeId: a3,
          roles: [
            { roleCode: "LOGISTICA", coDirector: false },
            { roleCode: "GENERAL", coDirector: true },
          ],
        },
      ]),
    ).rejects.toThrow(t("T-2282", { motivos: newMember }));
  });

  it("quien vuelve de licencia con la condición guardada de nuevo reportado como activo queda en error en el roster hasta su aval", async () => {
    const termId = await seedTerm();
    const previous = previousTermCode();
    await seedCommittee("a3");
    const adminId = await seedMember("gh.vuelve@eafit.edu.co");
    const back = await seedMember("vuelve.activo@eafit.edu.co", { entryTermCode: previous });
    await getDb()
      .update(membership)
      .set({
        status: "ON_LEAVE",
        leaveUntil: todayKey(),
        leaveCondition: [
          { committeeId: null, probation: false, reportAsVeteran: true, resumedNew: true },
        ],
      })
      .where(eq(membership.personId, back));
    const draft = await preview(
      adminId,
      termId,
      csv([
        `Vuelve;Reportado;vuelve.activo@eafit.edu.co;;Derecho;A3;${previous};Activo;General de A3`,
      ]),
    );
    expect(draft.rows[0]).toMatchObject({
      group: "ERROR",
      errors: [expect.stringMatching(copyPattern("T-5158"))],
    });
  });

  it("la vista previa del roster avisa sin bloquear cuando nombra en un cargo de mesa a alguien que la casa no conocía, con ENTRADA de un semestre anterior", async () => {
    const termId = await seedTerm();
    const previous = previousTermCode();
    await seedCommittee("a3");
    const adminId = await seedMember("gh.roster@eafit.edu.co");
    const draft = await preview(
      adminId,
      termId,
      csv([
        `Nueva;En La Casa;nueva.casa@eafit.edu.co;;Derecho;A3;${previous};Activo;General de A3`,
        `Otra;Sin Cargo;otra.casa@eafit.edu.co;;Derecho;A3;${previous};Activo;`,
      ]),
    );
    const named = draft.rows.find((row) => row.email === "nueva.casa@eafit.edu.co");
    expect(named?.group).not.toBe("ERROR");
    expect(named?.warnings).toContainEqual(t("T-5218", { entrada: previous }));
    const plain = draft.rows.find((row) => row.email === "otra.casa@eafit.edu.co");
    expect(plain?.warnings ?? []).not.toContainEqual(t("T-5218", { entrada: previous }));
    // La regla no cambia: la fila se aplica con su cargo.
    const summary = await applyRosterImportAs({ personId: adminId, ip: null }, draft.jobId);
    expect(summary).toMatchObject({ created: 2, skipped: 0 });
    const [created] = await getDb()
      .select({ id: person.id })
      .from(person)
      .where(eq(person.email, "nueva.casa@eafit.edu.co"));
    const roles = await getDb()
      .select({ roleCode: committeeRoleAssignment.roleCode })
      .from(committeeRoleAssignment)
      .where(eq(committeeRoleAssignment.personId, created?.id ?? ""));
    expect(roles.map((row) => row.roleCode)).toEqual(["GENERAL"]);
  });
});
