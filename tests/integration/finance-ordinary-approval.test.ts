import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  decideFinancialApprovalAs,
  getBudgetSummary,
  pendingFinancialApprovals,
  requestBudgetApprovalAs,
  requestTransferAs,
} from "@/modules/finance";
import {
  approveBudgetAs,
  createBudgetAs,
  openBudgetAs,
  setBudgetLinesAs,
  updateBudgetAs,
} from "@/modules/finance/domain/commands";
import { auditLog, outbox } from "@/modules/system/schema";
import { t } from "@/shared/copy";
import {
  recordVpFinanceApprovalDate,
  seedAppointment,
  seedApprovedBudgetEvent,
  seedCommittee,
  seedMember,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

// ADMIN prepara el presupuesto ordinario y la VP Financiera decide (ADR-208, que enmienda ADR-059 y
// ADR-199): ADMIN crea el borrador, carga sus rubros y anota la aprobación de Desarrollo Estudiantil;
// la aprobación de la VP se pide como aval, con la misma acción que el extraordinario, y la decide
// quien ejerce el cargo. Abierto, el ordinario conserva los montos aprobados.

const now = new Date("2026-09-13T15:00:00Z");
const admin: { personId: string | null; ip: null } = { personId: null, ip: null };

async function fixture({ withVp = true } = {}) {
  const termId = await seedTerm("2026-2");
  const committeeId = await seedCommittee("teatro", "Teatro");
  const vp = { personId: await seedMember("vpfin@eafit.edu.co"), ip: null };
  const president = { personId: await seedMember("presi@eafit.edu.co"), ip: null };
  const finance = { personId: await seedMember("finanzas@eafit.edu.co"), ip: null };
  await seedAppointment(president.personId, termId, "PRESIDENT");
  if (withVp) await seedAppointment(vp.personId, termId, "VP_FINANCE");
  const scope = { committeeId };
  const values = { committeeId, year: 2026, submittedOn: "2025-12-10", notes: "Base cero" };
  const { id } = await createBudgetAs(admin, values);
  return { termId, committeeId, vp, president, finance, scope, values, id };
}

const lines = [
  { name: "Logística", assigned: 1000, sortOrder: 1 },
  { name: "Alimentación", assigned: 500, sortOrder: 2 },
];

async function rawLines(id: string) {
  return (await getBudgetSummary(id))?.rawLines ?? [];
}

describe("el aval de la VP Financiera para el presupuesto ordinario", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("ADMIN ya no registra la aprobación de la VP en ningún presupuesto; sí la de Desarrollo Estudiantil", async () => {
    const f = await fixture();
    await expect(
      approveBudgetAs(admin, f.id, { approver: "VP_FINANCE", on: "2026-01-10" }),
    ).rejects.toThrow(t("T-5163"));
    await approveBudgetAs(admin, f.id, { approver: "STUDENT_DEVELOPMENT", on: "2026-01-09" });
    expect((await getBudgetSummary(f.id))?.budget).toMatchObject({
      studentDevelopmentApprovedOn: "2026-01-09",
      vpFinanceApprovedOn: null,
    });
    await setBudgetLinesAs(admin, f.id, { lines });
    await expect(openBudgetAs(admin, f.id)).rejects.toThrow(t("T-2290"));
  });

  it("el borrador pide el aval con la misma acción que el extraordinario y la VP lo decide con fecha, persona y cargo", async () => {
    const f = await fixture();
    const ask = (who = admin) => requestBudgetApprovalAs(who, f.id, f.scope, now);
    await expect(ask()).rejects.toThrow(t("T-2291"));
    await setBudgetLinesAs(admin, f.id, { lines });
    await updateBudgetAs(admin, f.id, { ...f.values, submittedOn: "" });
    await expect(ask()).rejects.toThrow(t("T-5160"));
    await updateBudgetAs(admin, f.id, f.values);
    // ADMIN lo pide desde el detalle y el comité desde su área: es la misma solicitud.
    const [a, b] = await Promise.all([ask(), ask(f.finance)]);
    expect(b.id).toBe(a.id);
    const [pending] = await pendingFinancialApprovals();
    expect(pending).toMatchObject({
      id: a.id,
      committeeName: "Teatro",
      proposal: {
        kind: "ORDINARY",
        year: 2026,
        submittedOn: "2025-12-10",
        notes: "Base cero",
        lines: [
          { name: "Logística", assigned: 1000 },
          { name: "Alimentación", assigned: 500 },
        ],
      },
    });
    // Mientras la VP decide, los rubros no cambian.
    await expect(
      setBudgetLinesAs(admin, f.id, { lines: [{ name: "Logística", assigned: 900 }] }),
    ).rejects.toThrow(t("T-5161"));
    const vpOnly = t("T-5088", { cargo: "Vicepresidencia Financiera" });
    for (const who of [admin, f.president, f.finance])
      await expect(
        decideFinancialApprovalAs(who, a.id, { decision: "APPROVED" }, now),
      ).rejects.toThrow(vpOnly);
    await decideFinancialApprovalAs(
      f.vp,
      a.id,
      { decision: "REJECTED", note: "Falta base cero" },
      now,
    );
    const again = await ask();
    expect(again.id).not.toBe(a.id);
    await decideFinancialApprovalAs(f.vp, again.id, { decision: "APPROVED" }, now);
    const summary = await getBudgetSummary(f.id);
    expect(summary?.budget.vpFinanceApprovedOn).toBe("2026-09-13");
    expect(summary?.financialApprovals.find((row) => row.id === again.id)).toMatchObject({
      status: "APPROVED",
      decidedById: f.vp.personId,
      decidedAs: "HOLDER",
      decidedAt: now,
    });
    const notices = await getDb()
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(eq(outbox.eventType, "notification.requested"));
    expect(notices.map((n) => n.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ recipients: [{ personId: f.vp.personId }] }),
      ]),
    );
    const [approved] = await getDb()
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, f.id), eq(auditLog.action, "budget.approved")));
    expect(approved?.after).toMatchObject({ approver: "VP_FINANCE", approvalRequestId: again.id });
    // Abrir sigue exigiendo las dos aprobaciones.
    await expect(openBudgetAs(admin, f.id)).rejects.toThrow(t("T-2290"));
    await approveBudgetAs(admin, f.id, { approver: "STUDENT_DEVELOPMENT", on: "2026-09-14" });
    await openBudgetAs(admin, f.id);
    expect((await getBudgetSummary(f.id))?.budget.status).toBe("OPEN");
  });

  it("sin VP en funciones la Presidencia decide el aval del ordinario y queda que lo hizo supliendo", async () => {
    const f = await fixture({ withVp: false });
    await setBudgetLinesAs(admin, f.id, { lines });
    const { id } = await requestBudgetApprovalAs(admin, f.id, f.scope, now);
    await decideFinancialApprovalAs(f.president, id, { decision: "APPROVED" }, now);
    expect(
      (await getBudgetSummary(f.id))?.financialApprovals.find((row) => row.id === id),
    ).toMatchObject({ decidedAs: "PRESIDENCY", proposal: { kind: "ORDINARY" } });
  });

  it("si el borrador aprobado cambia sus rubros hay que pedir el aval de nuevo; guardarlos igual lo conserva", async () => {
    const f = await fixture();
    await setBudgetLinesAs(admin, f.id, { lines });
    const { id } = await requestBudgetApprovalAs(admin, f.id, f.scope, now);
    await decideFinancialApprovalAs(f.vp, id, { decision: "APPROVED" }, now);
    const current = await rawLines(f.id);
    const same = current.map(({ id, name, assigned, sortOrder }) => ({
      id,
      name,
      assigned,
      sortOrder,
    }));
    await setBudgetLinesAs(admin, f.id, { lines: same });
    expect((await getBudgetSummary(f.id))?.budget.vpFinanceApprovedOn).toBe("2026-09-13");
    await setBudgetLinesAs(admin, f.id, {
      lines: same.map((line) => (line.name === "Logística" ? { ...line, assigned: 1200 } : line)),
    });
    expect((await getBudgetSummary(f.id))?.budget.vpFinanceApprovedOn).toBeNull();
    // Se pide otra vez con los rubros nuevos.
    const again = await requestBudgetApprovalAs(admin, f.id, f.scope, now);
    expect(again.id).not.toBe(id);
  });
});

describe("el ordinario abierto conserva los montos aprobados", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  async function opened() {
    const f = await fixture();
    await setBudgetLinesAs(admin, f.id, { lines });
    await approveBudgetAs(admin, f.id, { approver: "STUDENT_DEVELOPMENT", on: "2026-01-09" });
    // Una fecha que ADMIN anotó antes de ADR-208: se conserva y sirve para abrir.
    await recordVpFinanceApprovalDate(f.id, "2026-01-10");
    await openBudgetAs(admin, f.id);
    expect((await getBudgetSummary(f.id))?.budget.vpFinanceApprovedOn).toBe("2026-01-10");
    const current = (await rawLines(f.id)).map(({ id, name, assigned, sortOrder }) => ({
      id,
      name,
      assigned,
      sortOrder,
    }));
    return { ...f, current };
  }

  it("no cambia el monto de un rubro, no borra uno ni crea uno con monto, y remite a la reasignación o a un extraordinario", async () => {
    const f = await opened();
    const [logistica, alimentacion] = f.current;
    if (!logistica || !alimentacion) throw new Error("Faltan rubros");
    const blocked = t("T-5164");
    await expect(
      setBudgetLinesAs(admin, f.id, {
        lines: [{ ...logistica, assigned: 1500 }, alimentacion],
      }),
    ).rejects.toThrow(blocked);
    await expect(setBudgetLinesAs(admin, f.id, { lines: [logistica] })).rejects.toThrow(blocked);
    await expect(
      setBudgetLinesAs(admin, f.id, {
        lines: [...f.current, { name: "Sonido", assigned: 100, sortOrder: 3 }],
      }),
    ).rejects.toThrow(blocked);
    expect((await getBudgetSummary(f.id))?.totals.assigned).toBe(1500);
  });

  it("sí renombra, reordena y crea un rubro en cero, que sirve de destino de una reasignación avalada", async () => {
    const f = await opened();
    const [logistica, alimentacion] = f.current;
    if (!logistica || !alimentacion) throw new Error("Faltan rubros");
    await setBudgetLinesAs(admin, f.id, {
      lines: [
        { ...alimentacion, name: "Refrigerios", sortOrder: 1 },
        { ...logistica, sortOrder: 2 },
        { name: "Sonido", assigned: 0, sortOrder: 3 },
      ],
    });
    const summary = await getBudgetSummary(f.id);
    expect(summary?.lines.map((line) => [line.name, line.assigned])).toEqual([
      ["Refrigerios", 500],
      ["Logística", 1000],
      ["Sonido", 0],
    ]);
    const sonido = summary?.rawLines.find((line) => line.name === "Sonido");
    if (!sonido) throw new Error("Falta el rubro en cero");
    const event = await seedApprovedBudgetEvent({
      committeeId: f.committeeId,
      budgetId: f.id,
      title: "Obra",
      eventOn: "2026-09-30",
      decidedAt: now,
    });
    const transfer = await requestTransferAs(
      f.finance,
      {
        budgetId: f.id,
        fromLineId: logistica.id,
        toLineId: sonido.id,
        amount: 200,
        reason: "Sonido de la obra",
        approvalId: event.id,
      },
      f.scope,
      now,
    );
    await decideFinancialApprovalAs(f.vp, transfer.id, { decision: "APPROVED" }, now);
    expect(
      (await getBudgetSummary(f.id))?.lines.find((line) => line.name === "Sonido")?.available,
    ).toBe(200);
  });
});
