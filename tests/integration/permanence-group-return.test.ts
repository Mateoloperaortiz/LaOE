import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { decideEntryAs } from "@/modules/crm";
import {
  addMembersAs,
  applyMemberImportAs,
  createGroupAs,
  evaluateAs,
  getGroupDetail,
  getSnapshot,
  groupJoinBlocker,
  listEvaluationTray,
  listGroupIdsOf,
  listGroups,
  previewMemberImport,
  recomputeSnapshots,
  removeMemberAs,
} from "@/modules/permanence";
import { addMembers, removeMember } from "@/modules/permanence/domain/groups";
import { t } from "@/shared/copy";
import {
  seedCall,
  seedCallEntry,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedRule,
  seedTerm,
} from "../factories";
import { heldThenSettled, holdCommand, outcome, rejectionsOf } from "../helpers/locks";
import { drainOutbox } from "../helpers/outbox";
import { warmPool } from "../helpers/pool";
import { auditRows } from "../helpers/records";
import { seedWorkCommittees } from "../helpers/work-committees";
import { truncateAll } from "./db";

// Volver a un grupo de trabajo (ADR-116): quien fue retirado vuelve a su misma pertenencia por los
// tres caminos (a mano, por archivo y por una convocatoria aceptada), queda pendiente de una
// evaluación nueva, y mientras está afuera no se le puede evaluar.

const asAdmin = { isAdmin: true };
/** Cuántas veces se repite una carrera: una sola ronda puede caer en el orden que no la muestra. */
const RACE_ROUNDS = 5;

async function memberOf(groupId: string, personId: string) {
  return (await getGroupDetail(groupId))?.members.find((member) => member.personId === personId);
}

/** Las personas que el evaluador ve en su bandeja para ese grupo. */
async function trayOf(termId: string, groupId: string): Promise<string[]> {
  const [group] = await listEvaluationTray(termId, [groupId]);
  return group?.members.map((member) => member.personId) ?? [];
}

async function returnAudits() {
  return auditRows("work-group.member-returned");
}

describe("volver a un grupo de trabajo", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("a mano: quien fue retirado vuelve a su misma pertenencia y aparece en la bandeja del evaluador", async () => {
    const termId = await seedTerm();
    const person = await seedMember("vuelve@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, {
      termId,
      kind: "GAP_OE",
      name: "GAP OE VTG",
    });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    const first = await memberOf(id, person);
    await removeMemberAs(SYSTEM_ACTOR, id, person);
    expect(await trayOf(termId, id)).toEqual([]);

    const result = await addMembersAs(SYSTEM_ACTOR, id, [person]);

    const back = await memberOf(id, person);
    expect(back).toMatchObject({ leftAt: null, evaluation: "PENDING" });
    // La misma fila, con su fecha de ingreso: no nace una pertenencia nueva.
    expect((await getGroupDetail(id))?.members).toHaveLength(1);
    expect(back?.joinedAt).toEqual(first?.joinedAt);
    expect(result).toEqual({ added: 1, returned: [person], already: [] });
    expect(await trayOf(termId, id)).toEqual([person]);
    expect(await listGroupIdsOf(person)).toEqual([id]);
    const { rows } = await listGroups({ q: "", termId, kind: undefined, page: 1, pageSize: 20 });
    expect(rows[0]).toMatchObject({ members: 1, pending: 1 });
    // Y su evaluación vuelve a contar: el evaluador la puede calificar.
    await evaluateAs(
      SYSTEM_ACTOR,
      { groupId: id, personId: person, evaluation: "GOOD", note: "" },
      asAdmin,
    );
    expect(await memberOf(id, person)).toMatchObject({ evaluation: "GOOD", leftAt: null });
    expect(await returnAudits()).toHaveLength(1);
  });

  it("quien vuelve queda pendiente de una evaluación nueva y la anterior queda en la auditoría", async () => {
    const termId = await seedTerm();
    const person = await seedMember("evaluada@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, {
      termId,
      kind: "BARRA_BRAVA",
      name: "Barra brava",
    });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    await evaluateAs(
      SYSTEM_ACTOR,
      { groupId: id, personId: person, evaluation: "GOOD", note: "" },
      asAdmin,
    );
    await removeMemberAs(SYSTEM_ACTOR, id, person);

    await addMembersAs(SYSTEM_ACTOR, id, [person]);

    expect(await memberOf(id, person)).toMatchObject({
      leftAt: null,
      evaluation: "PENDING",
      evaluatedAt: null,
      evaluatedById: null,
      note: null,
    });
    const [audit] = await returnAudits();
    expect(audit?.before).toMatchObject({ evaluation: "GOOD" });
  });

  // Decisión abierta 32: quien vuelve queda pendiente, y el cómputo le sigue contando la evaluación
  // a quien salió ya evaluada. Así que retirar y volver a agregar a alguien con «Bien» le quita
  // esos puntos hasta que la evalúen otra vez. Si al volver debe conservar su evaluación no está
  // decidido: esta prueba fija la conducta de hoy con el criterio calculado.
  it("quien vuelve ya evaluada deja de sumar en su criterio hasta que la evalúan otra vez (decisión abierta 32)", async () => {
    const termId = await seedTerm();
    const person = await seedMember("criterio@eafit.edu.co");
    // La tabla de permanencia se arma sobre el roster del término: un comité y el criterio GAP OE.
    await seedCommitteeMembership(person, await seedCommittee("a3"), termId);
    await seedRule(termId, "gap-oe", {
      label: "GAP OE",
      weight: 5,
      computation: "GROUP_EVALUATED",
      params: { groupKind: "GAP_OE", mode: "FIXED" },
    });
    const criterion = async () => {
      await recomputeSnapshots(termId);
      return (await getSnapshot(person, termId))?.general.find((item) => item.key === "gap-oe");
    };
    const { id } = await createGroupAs(SYSTEM_ACTOR, {
      termId,
      kind: "GAP_OE",
      name: "GAP OE VTG",
    });
    const good = { groupId: id, personId: person, evaluation: "GOOD" as const, note: "" };
    const counted = {
      achieved: 5,
      detail: { type: "GROUP_EVALUATED", goodCount: 1, pendingCount: 0 },
    };
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    await evaluateAs(SYSTEM_ACTOR, good, asAdmin);
    expect(await criterion()).toMatchObject(counted);
    // A quien salió ya evaluada el cómputo le sigue contando su evaluación.
    await removeMemberAs(SYSTEM_ACTOR, id, person);
    expect(await criterion()).toMatchObject(counted);

    await addMembersAs(SYSTEM_ACTOR, id, [person]);

    // Volvió pendiente: la evaluación de antes ya no suma.
    expect(await criterion()).toMatchObject({
      achieved: 0,
      detail: { goodCount: 0, pendingCount: 1, groups: [{ groupId: id, evaluation: "PENDING" }] },
    });
    // Y la nueva sí cuenta.
    await evaluateAs(SYSTEM_ACTOR, good, asAdmin);
    expect(await criterion()).toMatchObject({
      ...counted,
      remaining: 0,
      detail: { ...counted.detail, groups: [{ groupId: id, evaluation: "GOOD" }] },
    });
  });

  it("por archivo: la vista previa la ofrece para agregar y al aplicar entra", async () => {
    const termId = await seedTerm();
    const person = await seedMember("archivo@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, {
      termId,
      kind: "GAP",
      name: "GAP Días EAFIT",
    });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    await removeMemberAs(SYSTEM_ACTOR, id, person);
    const csv = "CORREO\narchivo@eafit.edu.co\n";
    expect(await previewMemberImport(id, csv)).toMatchObject({ add: 1, already: 0 });

    const result = await applyMemberImportAs(SYSTEM_ACTOR, id, csv);

    expect(await memberOf(id, person)).toMatchObject({ leftAt: null });
    expect(result).toMatchObject({ added: 1, add: 1, already: 0 });
  });

  it("por archivo: quien entra por otro lado entre la vista previa y el clic sale como que ya estaba", async () => {
    const termId = await seedTerm();
    const person = await seedMember("cruce@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, {
      termId,
      kind: "GAP",
      name: "GAP Días EAFIT",
    });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    await removeMemberAs(SYSTEM_ACTOR, id, person);
    const csv = "CORREO\ncruce@eafit.edu.co\n";
    // El alta a mano queda escrita y sin confirmar: la vista previa del archivo todavía la ofrece.
    const statuses = new Map([[person, { name: "", status: "ACTIVE" }]]);
    const held = await holdCommand(SYSTEM_ACTOR, (ctx) =>
      addMembers(ctx, id, [person], { statuses }),
    );
    const { during, after } = await heldThenSettled(held, () =>
      applyMemberImportAs(SYSTEM_ACTOR, id, csv),
    );
    // El archivo hace cola por la fila de la pertenencia y la encuentra viva.
    expect(during).toBe("hizo cola");
    // Lo que la pantalla dice: nadie entró por el archivo y la fila pasó de «agregar» a «ya estaba».
    expect(after).toMatchObject({
      status: "fulfilled",
      value: { added: 0, add: 0, already: 1, rows: [{ outcome: "ALREADY" }] },
    });
    expect(await returnAudits()).toHaveLength(1);
    expect(await memberOf(id, person)).toMatchObject({ leftAt: null });
  });

  it("por convocatoria aceptada: el trabajo que agrega la devuelve al grupo", async () => {
    const termId = await seedTerm();
    const person = await seedMember("convocada@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, {
      termId,
      kind: "GAP",
      name: "GAP Inventiva",
    });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    await removeMemberAs(SYSTEM_ACTOR, id, person);
    const callId = await seedCall(termId, id, { selection: "MANUAL" });
    const entryId = await seedCallEntry(callId, person, "APPLIED");

    await decideEntryAs(SYSTEM_ACTOR, callId, entryId, "ACCEPTED", undefined, {
      joinBlocker: groupJoinBlocker,
    });
    await drainOutbox();

    expect(await memberOf(id, person)).toMatchObject({ leftAt: null });
    expect(await listGroupIdsOf(person)).toEqual([id]);
  });

  it("volver respeta el tope de dos comités de trabajo", async () => {
    const termId = await seedTerm();
    const person = await seedMember("tope@eafit.edu.co", { firstName: "Tere", lastName: "Tope" });
    const [cap, cgh, cml] = await seedWorkCommittees(termId);
    if (!cap || !cgh || !cml) throw new Error("faltan comités de trabajo");
    await addMembersAs(SYSTEM_ACTOR, cap, [person]);
    await removeMemberAs(SYSTEM_ACTOR, cap, person);
    await addMembersAs(SYSTEM_ACTOR, cgh, [person]);
    await addMembersAs(SYSTEM_ACTOR, cml, [person]);

    await expect(addMembersAs(SYSTEM_ACTOR, cap, [person])).rejects.toThrow(
      t("T-2284", { nombre: "Tere Tope" }),
    );

    expect((await memberOf(cap, person))?.leftAt).toBeInstanceOf(Date);
  });

  it("dos altas simultáneas de quien vuelve dejan una sola entrada", async () => {
    const termId = await seedTerm();
    const person = await seedMember("doble@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, { termId, kind: "GAP_OE", name: "GAP OE" });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    // Las dos altas arrancan con su conexión ya abierta: si no, la primera confirma antes de que la
    // otra lea y la prueba pasa aunque nadie espere la fila.
    await warmPool();

    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      await removeMemberAs(SYSTEM_ACTOR, id, person);

      const results = await Promise.all([
        addMembersAs(SYSTEM_ACTOR, id, [person]),
        addMembersAs(SYSTEM_ACTOR, id, [person]),
      ]);

      // Una la devuelve y la otra espera la fila y la encuentra viva: no vuelve dos veces.
      expect(results.map((result) => result.added).sort()).toEqual([0, 1]);
      expect(results.flatMap((result) => result.returned)).toEqual([person]);
      expect(results.flatMap((result) => result.already)).toEqual([person]);
      expect(await returnAudits()).toHaveLength(round);
      expect(await memberOf(id, person)).toMatchObject({ leftAt: null });
    }
  });

  it("dos altas simultáneas a dos comités de trabajo no pasan el tope", async () => {
    const termId = await seedTerm();
    const [cap, cgh, cml] = await seedWorkCommittees(termId);
    if (!cap || !cgh || !cml) throw new Error("faltan comités de trabajo");
    // A solas o después de otra prueba, las dos altas arrancan con su conexión ya abierta.
    await warmPool();

    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      const person = await seedMember(`carrera-${round}@eafit.edu.co`, {
        firstName: "Caro",
        lastName: "Carrera",
      });
      await addMembersAs(SYSTEM_ACTOR, cap, [person]);

      const settled = await Promise.allSettled([
        addMembersAs(SYSTEM_ACTOR, cgh, [person]),
        addMembersAs(SYSTEM_ACTOR, cml, [person]),
      ]);

      // Cuentan y escriben bajo el mismo candado: la segunda ya ve dos comités y recibe el motivo.
      expect(await listGroupIdsOf(person)).toHaveLength(2);
      const rejected = rejectionsOf(settled);
      expect(rejected).toHaveLength(1);
      expect(String(rejected[0])).toContain(t("T-2284", { nombre: "Caro Carrera" }));
    }
  });

  it("no se puede evaluar a quien ya salió del grupo", async () => {
    const termId = await seedTerm();
    const person = await seedMember("salio@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, { termId, kind: "GAP_OE", name: "GAP OE" });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    await removeMemberAs(SYSTEM_ACTOR, id, person);

    await expect(
      evaluateAs(
        SYSTEM_ACTOR,
        { groupId: id, personId: person, evaluation: "GOOD", note: "" },
        asAdmin,
      ),
    ).rejects.toThrow(t("T-3213"));

    expect(await memberOf(id, person)).toMatchObject({ evaluation: "PENDING" });
  });

  it("evaluar a quien otro está retirando espera el retiro y recibe que ya salió", async () => {
    const termId = await seedTerm();
    const person = await seedMember("saliendo@eafit.edu.co");
    const { id } = await createGroupAs(SYSTEM_ACTOR, { termId, kind: "GAP_OE", name: "GAP OE" });
    await addMembersAs(SYSTEM_ACTOR, id, [person]);
    // El retiro queda escrito y sin confirmar: quien evalúa todavía lee a la persona en el grupo.
    const held = await holdCommand(SYSTEM_ACTOR, (ctx) => removeMember(ctx, id, person));
    const { during, after } = await heldThenSettled(held, () =>
      evaluateAs(
        SYSTEM_ACTOR,
        { groupId: id, personId: person, evaluation: "GOOD", note: "" },
        asAdmin,
      ),
    );
    expect(during).toBe("hizo cola");
    expect(outcome(after)).toBe(t("T-3213"));
    const member = await memberOf(id, person);
    expect(member).toMatchObject({ evaluation: "PENDING" });
    expect(member?.leftAt).toBeInstanceOf(Date);
  });
});
