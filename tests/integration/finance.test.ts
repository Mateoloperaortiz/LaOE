import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand } from "@/db/tx";
import {
  decideFinancialApprovalAs,
  recordPurchasePaymentAs,
  requestPurchaseAs,
  requestTransferAs,
} from "@/modules/finance";
import { decideEventApproval, listEventApprovals } from "@/modules/finance/domain/approvals";
import { getBudgetSummary, listCommitteeBudgets } from "@/modules/finance/domain/budgets";
import {
  approveBudgetAs,
  closeBudgetAs,
  createBudgetAs,
  decideEventApprovalAs,
  openBudgetAs,
  requestEventApprovalAs,
  sanctionBudgetAs,
  setBudgetLinesAs,
  submitPrerequestAs,
} from "@/modules/finance/domain/commands";
import { auditLog } from "@/modules/system/schema";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { formatMoney } from "@/shared/lib/money";
import {
  recordVpFinanceApprovalDate,
  seedAppointment,
  seedCommittee,
  seedMember,
  seedTerm,
} from "../factories";
import { copyPattern } from "../helpers/copy";
import { warmPool } from "../helpers/pool";
import { truncateAll } from "./db";

// Presupuesto del comité (ADR-059; ADR-060 regla 12): ordinario y extraordinario, aprobaciones antes
// de abrir, rubros, presolicitud mensual, gastos y traslados con disponible, aval de evento y sanción.

const admin = { personId: null, ip: null };

/** La Presidencia decide los avales por su cargo (ADR-195); aquí la tiene en los dos semestres del año. */
async function presidencia(): Promise<{ personId: string; ip: null }> {
  const personId = await seedMember("presidencia.finanzas@eafit.edu.co");
  for (const code of ["2026-1", "2026-2"]) {
    await seedAppointment(personId, await seedTerm(code), "PRESIDENT");
  }
  return { personId, ip: null };
}

async function openBudgetFor(committeeId: string, year = 2026): Promise<string> {
  const { id } = await createBudgetAs(admin, { committeeId, year });
  await setBudgetLinesAs(admin, id, {
    lines: [
      { name: "Logística", assigned: 1000, sortOrder: 1 },
      { name: "Alimentación", assigned: 500, sortOrder: 2 },
    ],
  });
  await approveBudgetAs(admin, id, { approver: "STUDENT_DEVELOPMENT", on: "2026-01-09" });
  await recordVpFinanceApprovalDate(id, "2026-01-10");
  await openBudgetAs(admin, id);
  return id;
}

async function lineIds(budgetId: string): Promise<{ logistica: string; alimentacion: string }> {
  const summary = await getBudgetSummary(budgetId);
  const logistica = summary?.rawLines.find((line) => line.name === "Logística")?.id ?? "";
  const alimentacion = summary?.rawLines.find((line) => line.name === "Alimentación")?.id ?? "";
  return { logistica, alimentacion };
}

describe("presupuesto del comité", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-13T12:00:00Z"));
    await truncateAll();
  });
  afterEach(() => vi.useRealTimers());
  afterAll(() => closeDb());

  it("un ordinario por comité y año, extraordinarios con actividad, y se abre solo aprobado y con rubros", async () => {
    const a3 = await seedCommittee("a3", "A3");
    const { id } = await createBudgetAs(admin, { committeeId: a3, year: 2026 });
    await expect(createBudgetAs(admin, { committeeId: a3, year: 2026 })).rejects.toThrow(
      t("T-2287", { año: 2026 }),
    );
    await expect(
      createBudgetAs(admin, { committeeId: a3, year: 2026, kind: "EXTRAORDINARY" }),
    ).rejects.toThrow();
    await createBudgetAs(admin, {
      committeeId: a3,
      year: 2026,
      kind: "EXTRAORDINARY",
      title: "Festival de cine",
    });
    expect((await listCommitteeBudgets(a3, 2026)).map((row) => row.kind)).toEqual([
      "ORDINARY",
      "EXTRAORDINARY",
    ]);

    await expect(openBudgetAs(admin, id)).rejects.toThrow(t("T-2290"));
    await approveBudgetAs(admin, id, { approver: "STUDENT_DEVELOPMENT", on: "2026-01-09" });
    // La aprobación de la VP ya no la anota ADMIN: se pide como aval (ADR-208).
    await expect(
      approveBudgetAs(admin, id, { approver: "VP_FINANCE", on: "2026-01-10" }),
    ).rejects.toThrow(t("T-5163"));
    await recordVpFinanceApprovalDate(id, "2026-01-10");
    await expect(openBudgetAs(admin, id)).rejects.toThrow(t("T-2291"));
    await setBudgetLinesAs(admin, id, { lines: [{ name: "Logística", assigned: 1000 }] });
    // Cambiar los rubros del borrador aprobado lo deja sin el aval de la VP (ADR-208).
    await expect(openBudgetAs(admin, id)).rejects.toThrow(t("T-2290"));
    await recordVpFinanceApprovalDate(id, "2026-01-10");
    await openBudgetAs(admin, id);
    expect((await getBudgetSummary(id))?.budget.status).toBe("OPEN");
  });

  it("presolicitud del mes, gasto y traslado sin superar el disponible; nada se borra con movimientos", async () => {
    const a3 = await seedCommittee("a3", "A3");
    const financiero = await seedMember("fin@eafit.edu.co");
    const actor = { personId: financiero, ip: null };
    const id = await openBudgetFor(a3);
    const { logistica, alimentacion } = await lineIds(id);

    // Sin presolicitud del mes no hay acceso a los recursos (Est. art. 38.3).
    await expect(
      requestPurchaseAs(
        actor,
        {
          budgetId: id,
          lineId: logistica,
          plannedOn: "2026-09-13",
          amount: 100,
          description: "Carpas",
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(t("T-2292", { mes: "2026-09" }));
    await submitPrerequestAs(actor, { budgetId: id, month: "2026-09" }, { committeeId: a3 });
    await expect(
      submitPrerequestAs(actor, { budgetId: id, month: "2026-09" }, { committeeId: a3 }),
    ).rejects.toThrow(t("T-2297", { mes: "2026-09" }));
    const purchase = await requestPurchaseAs(
      actor,
      {
        budgetId: id,
        lineId: logistica,
        plannedOn: "2026-09-13",
        amount: 100,
        description: "Carpas",
        supplier: "Carpas del Valle",
      },
      { committeeId: a3 },
    );
    const presi = await presidencia();
    await decideFinancialApprovalAs(presi, purchase.id, { decision: "APPROVED" });
    await recordPurchasePaymentAs(
      actor,
      { budgetId: id, purchaseId: purchase.id, paidOn: "2026-09-13" },
      { committeeId: a3 },
    );
    await expect(
      requestPurchaseAs(
        actor,
        {
          budgetId: id,
          lineId: logistica,
          plannedOn: "2026-09-14",
          amount: 901,
          description: "Demasiado",
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(copyPattern("T-2196", { rubro: "Logística" }));
    await expect(
      requestTransferAs(
        actor,
        {
          budgetId: id,
          fromLineId: logistica,
          toLineId: logistica,
          amount: 10,
          reason: "Mismo rubro",
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(t("T-2293"));
    const transfer = {
      budgetId: id,
      fromLineId: logistica,
      toLineId: alimentacion,
      amount: 400,
      reason: "Sobró logística",
    };
    await expect(requestTransferAs(actor, transfer, { committeeId: a3 })).rejects.toThrow(
      t("T-2294"),
    );
    const { id: approvedId } = await requestEventApprovalAs(actor, {
      committeeId: a3,
      budgetId: id,
      title: "Evento sintético",
      eventOn: "2026-11-20",
      riskLevel: "GREEN",
      riskJustification: "Actividad de rutina, sin publicaciones sensibles",
    });
    await decideEventApprovalAs(presi, approvedId, { decision: "APPROVED" });
    const asked = await requestTransferAs(
      actor,
      {
        budgetId: id,
        fromLineId: logistica,
        toLineId: alimentacion,
        amount: 400,
        approvalId: approvedId,
        reason: "Sobró logística",
      },
      { committeeId: a3 },
    );
    expect((await getBudgetSummary(id))?.transfers).toHaveLength(0);
    await decideFinancialApprovalAs(presi, asked.id, { decision: "APPROVED" });
    const summary = await getBudgetSummary(id);
    expect(summary?.lines.map((line) => [line.name, line.available])).toEqual([
      ["Logística", 500],
      ["Alimentación", 900],
    ]);
    expect(summary?.totals).toEqual({ assigned: 1500, spent: 100, committed: 0, available: 1400 });
    expect(summary?.expenses[0]).toMatchObject({
      supplier: "Carpas del Valle",
      lineName: "Logística",
    });

    // Un rubro con movimientos no se borra.
    await expect(
      setBudgetLinesAs(admin, id, {
        lines: [{ id: logistica, name: "Logística", assigned: 1000 }],
      }),
    ).rejects.toThrow(t("T-2289", { rubro: "Alimentación" }));

    // La sanción del 10 % ajusta lo asignado (Regl. art. 66) y cerrar bloquea los movimientos.
    await sanctionBudgetAs(admin, id, { percent: 10, reason: "Presentado tarde" });
    expect((await getBudgetSummary(id))?.totals.assigned).toBe(1350);
    await closeBudgetAs(admin, id);
    await expect(
      submitPrerequestAs(actor, { budgetId: id, month: "2026-10" }, { committeeId: a3 }),
    ).rejects.toThrow(t("T-2204", { año: 2026 }));
    const acciones = (await getDb().select().from(auditLog).where(eq(auditLog.entityId, id))).map(
      (row) => row.action,
    );
    expect(acciones).toEqual(
      expect.arrayContaining([
        "budget.created",
        "budget.lines-set",
        "budget.approved",
        "budget.opened",
        "budget.prerequest",
        "budget.expense",
        "budget.transfer",
        "budget.sanctioned",
        "budget.closed",
      ]),
    );
  });

  it("el aval de evento lo decide la Presidencia una vez y liga gastos y traslados antes del evento", async () => {
    const a3 = await seedCommittee("a3", "A3");
    const pixel = await seedCommittee("pixel", "PIXEL");
    const financiero = await seedMember("fin@eafit.edu.co");
    const actor = { personId: financiero, ip: null };
    const id = await openBudgetFor(a3);
    const { logistica, alimentacion } = await lineIds(id);
    await submitPrerequestAs(actor, { budgetId: id, month: "2026-09" }, { committeeId: a3 });

    await expect(
      submitPrerequestAs(actor, { budgetId: id, month: "2026-13" }, { committeeId: a3 }),
    ).rejects.toThrow();
    await expect(
      submitPrerequestAs(actor, { budgetId: id, month: "2027-01" }, { committeeId: a3 }),
    ).rejects.toThrow(t("T-2329", { año: 2026 }));
    await expect(
      requestEventApprovalAs(actor, {
        committeeId: pixel,
        budgetId: id,
        title: "Ajeno",
        eventOn: "2026-11-20",
        riskLevel: "GREEN",
        riskJustification: "Actividad de rutina, sin publicaciones sensibles",
      }),
    ).rejects.toThrow(t("T-2294"));
    await expect(
      requestEventApprovalAs(actor, {
        committeeId: a3,
        budgetId: id,
        title: "Otro año",
        eventOn: "2027-11-20",
        riskLevel: "GREEN",
        riskJustification: "Actividad de rutina, sin publicaciones sensibles",
      }),
    ).rejects.toThrow(t("T-2329", { año: 2026 }));
    const { id: aval } = await requestEventApprovalAs(actor, {
      committeeId: a3,
      budgetId: id,
      title: "Noche de talentos",
      eventOn: "2026-11-20",
      riskLevel: "GREEN",
      riskJustification: "Actividad de rutina, sin publicaciones sensibles",
    });
    const { id: pasado } = await requestEventApprovalAs(actor, {
      committeeId: a3,
      title: "Ya pasó",
      eventOn: "2026-01-15",
      riskLevel: "GREEN",
      riskJustification: "Actividad de rutina, sin publicaciones sensibles",
    });
    const { id: ajeno } = await requestEventApprovalAs(actor, {
      committeeId: pixel,
      title: "De otro comité",
      eventOn: "2026-11-20",
      riskLevel: "GREEN",
      riskJustification: "Actividad de rutina, sin publicaciones sensibles",
    });
    // Pendiente no sirve como aval.
    await expect(
      requestPurchaseAs(
        actor,
        {
          budgetId: id,
          lineId: logistica,
          plannedOn: "2026-09-13",
          amount: 50,
          description: "Sonido",
          approvalId: aval,
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(t("T-2294"));
    const presi = await presidencia();
    await expect(decideEventApprovalAs(presi, pasado, { decision: "APPROVED" })).rejects.toThrow(
      t("T-2330"),
    );
    // Un aval histórico se aprobó antes de su evento; hoy ya no permite traslados.
    await runCommand(presi, (ctx) =>
      decideEventApproval(ctx, pasado, { decision: "APPROVED" }, new Date("2026-01-10T12:00:00Z")),
    );
    // La Presidencia decide los avales de todos los comités, tengan o no presupuesto (ADR-195).
    for (const approvalId of [aval, ajeno]) {
      await decideEventApprovalAs(presi, approvalId, { decision: "APPROVED", note: "Adelante" });
    }
    await expect(
      decideEventApprovalAs(presi, aval, { decision: "REJECTED", note: "Tarde" }),
    ).rejects.toThrow(t("T-2296"));
    await expect(
      requestPurchaseAs(
        actor,
        {
          budgetId: id,
          lineId: logistica,
          plannedOn: "2026-09-12",
          amount: 50,
          description: "Anterior al aval",
          approvalId: aval,
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(t("T-2330"));
    const purchase = await requestPurchaseAs(
      actor,
      {
        budgetId: id,
        lineId: logistica,
        plannedOn: "2026-09-13",
        amount: 50,
        description: "Sonido",
        approvalId: aval,
      },
      { committeeId: a3 },
    );
    await decideFinancialApprovalAs(presi, purchase.id, { decision: "APPROVED" });
    await recordPurchasePaymentAs(
      actor,
      { budgetId: id, purchaseId: purchase.id, paidOn: "2026-09-13" },
      { committeeId: a3 },
    );
    await expect(
      requestPurchaseAs(
        actor,
        {
          budgetId: id,
          lineId: logistica,
          plannedOn: "2026-09-13",
          amount: 50,
          description: "Ajeno",
          approvalId: ajeno,
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(t("T-2294"));
    // Las reasignaciones se presentan antes del evento (Est. art. 38 par. 2).
    await expect(
      requestTransferAs(
        actor,
        {
          budgetId: id,
          fromLineId: logistica,
          toLineId: alimentacion,
          amount: 10,
          reason: "Tarde",
          approvalId: pasado,
        },
        { committeeId: a3 },
      ),
    ).rejects.toThrow(copyPattern("T-2295"));
    const asked = await requestTransferAs(
      actor,
      {
        budgetId: id,
        fromLineId: logistica,
        toLineId: alimentacion,
        amount: 10,
        reason: "A tiempo",
        approvalId: aval,
      },
      { committeeId: a3 },
    );
    await decideFinancialApprovalAs(presi, asked.id, { decision: "APPROVED" });
    const summary = await getBudgetSummary(id);
    expect(summary?.expenses[0]?.approvalTitle).toBe("Noche de talentos");
    expect(summary?.transfers[0]?.approvalTitle).toBe("Noche de talentos");
    expect(
      (await listEventApprovals({ committeeId: a3, status: "APPROVED" })).map((r) => r.title),
    ).toEqual(["Ya pasó", "Noche de talentos"]);
    const error = await decideEventApprovalAs(presi, "no-existe-000", {
      decision: "APPROVED",
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
  });

  it("dos compras a la vez que juntas superan el disponible de un rubro: la VP aprueba una y la otra recibe el error de dominio con lo que queda", async () => {
    // Antes de ADR-207 las dos se aprobaban y el segundo pago rebotaba con la plata ya gastada. Ahora
    // aprobar aparta el saldo: la segunda aprobación ya ve lo comprometido por la primera.
    const a3 = await seedCommittee("a3", "A3");
    const financiero = await seedMember("fin@eafit.edu.co");
    const actor = { personId: financiero, ip: null };
    const id = await openBudgetFor(a3);
    const { logistica } = await lineIds(id);
    await submitPrerequestAs(actor, { budgetId: id, month: "2026-09" }, { committeeId: a3 });
    const ask = (description: string) =>
      requestPurchaseAs(
        actor,
        {
          budgetId: id,
          lineId: logistica,
          plannedOn: "2026-09-13",
          amount: 600,
          description,
        },
        { committeeId: a3 },
      );

    // Logística tiene 1000: cada compra de 600 cabe sola, las dos juntas no. Pendientes no apartan.
    await warmPool();
    const presi = await presidencia();
    const purchases = await Promise.all([ask("Carpas"), ask("Sonido")]);
    const outcomes = await Promise.allSettled(
      purchases.map((p) => decideFinancialApprovalAs(presi, p.id, { decision: "APPROVED" })),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejections = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected",
    );
    expect(rejections).toHaveLength(1);
    // La que esperó el candado del presupuesto ya vio lo apartado por la otra: el error dice lo que queda.
    expect(rejections[0]?.reason).toBeInstanceOf(DomainError);
    expect(rejections[0]?.reason).toMatchObject({
      message: t("T-2196", { rubro: "Logística", monto: formatMoney(400) }),
      field: "amount",
    });
    const approved = (await getBudgetSummary(id))?.financialApprovals.find(
      (row) => row.status === "APPROVED",
    );
    if (!approved) throw new Error("Falta la compra aprobada");
    expect(
      (await getBudgetSummary(id))?.lines.find((line) => line.name === "Logística"),
    ).toMatchObject({
      spent: 0,
      committed: 600,
      available: 400,
    });
    await recordPurchasePaymentAs(
      actor,
      { budgetId: id, purchaseId: approved.id, paidOn: "2026-09-13" },
      { committeeId: a3 },
    );
    const summary = await getBudgetSummary(id);
    expect(summary?.expenses).toHaveLength(1);
    expect(summary?.lines.find((line) => line.name === "Logística")).toMatchObject({
      spent: 600,
      committed: 0,
      available: 400,
    });
  });

  it("dos traslados a la vez que juntos superan el disponible del rubro de origen: entra uno y el otro recibe el error de dominio", async () => {
    const a3 = await seedCommittee("a3", "A3");
    const financiero = await seedMember("fin@eafit.edu.co");
    const actor = { personId: financiero, ip: null };
    const id = await openBudgetFor(a3);
    const { logistica, alimentacion } = await lineIds(id);
    const { id: aval } = await requestEventApprovalAs(actor, {
      committeeId: a3,
      budgetId: id,
      title: "Noche de talentos",
      eventOn: "2026-11-20",
      riskLevel: "GREEN",
      riskJustification: "Actividad de rutina, sin publicaciones sensibles",
    });
    const presi = await presidencia();
    await decideEventApprovalAs(presi, aval, {
      decision: "APPROVED",
      note: "Adelante",
    });
    const move = (reason: string) =>
      requestTransferAs(
        actor,
        {
          budgetId: id,
          fromLineId: logistica,
          toLineId: alimentacion,
          amount: 600,
          reason,
          approvalId: aval,
        },
        { committeeId: a3 },
      );

    // Logística tiene 1000: cada traslado de 600 cabe solo, los dos juntos no.
    await warmPool();
    const requests = await Promise.all([move("Refrigerios"), move("Almuerzos")]);
    const outcomes = await Promise.allSettled(
      requests.map((req) => decideFinancialApprovalAs(presi, req.id, { decision: "APPROVED" })),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejections = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected",
    );
    expect(rejections).toHaveLength(1);
    // El que esperó el candado del presupuesto ya vio el traslado del otro: el error dice lo que queda.
    expect(rejections[0]?.reason).toBeInstanceOf(DomainError);
    expect(rejections[0]?.reason).toMatchObject({
      message: t("T-2196", { rubro: "Logística", monto: formatMoney(400) }),
      field: "amount",
    });
    const summary = await getBudgetSummary(id);
    expect(summary?.transfers).toHaveLength(1);
    expect(summary?.lines.find((line) => line.name === "Logística")).toMatchObject({
      available: 400,
    });
    expect(summary?.lines.find((line) => line.name === "Alimentación")).toMatchObject({
      available: 1100,
    });
  });

  it("una aprobación y una negación a la vez del mismo aval: vale una sola, la otra recibe que ya fue decidido y queda lo que dijo la que valió", async () => {
    const a3 = await seedCommittee("a3", "A3");
    const financiero = await seedMember("fin@eafit.edu.co");
    const { id: aval } = await requestEventApprovalAs(
      { personId: financiero, ip: null },
      {
        committeeId: a3,
        title: "Noche de talentos",
        eventOn: "2026-11-20",
        riskLevel: "GREEN" as const,
        riskJustification: "Actividad de rutina, sin publicaciones sensibles",
      },
    );
    const presi = await presidencia();
    const decisions = ["APPROVED", "REJECTED"] as const;

    await warmPool();
    const outcomes = await Promise.allSettled(
      decisions.map((decision) => decideEventApprovalAs(presi, aval, { decision, note: decision })),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejections = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected",
    );
    expect(rejections).toHaveLength(1);
    // La que esperó el candado del aval ya lo encontró decidido.
    expect(rejections[0]?.reason).toBeInstanceOf(DomainError);
    expect(rejections[0]?.reason).toMatchObject({ message: t("T-2296") });
    // Cuál de las dos entra primero no está fijado: el estado, la nota y la auditoría son de esa.
    const winner = decisions[outcomes.findIndex((outcome) => outcome.status === "fulfilled")];
    const [row] = await listEventApprovals({ committeeId: a3 });
    expect(row).toMatchObject({ status: winner, decisionNote: winner });
    const decided = await getDb()
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "event-approval.decided"), eq(auditLog.entityId, aval)));
    expect(decided).toHaveLength(1);
    expect(decided[0]?.after).toMatchObject({ status: winner, note: winner });
  });
});
