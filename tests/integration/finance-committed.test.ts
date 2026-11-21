import { createId } from "@paralleldrive/cuid2";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  decideFinancialApprovalAs,
  desistPurchaseAs,
  getBudgetSummary,
  pendingFinancialApprovals,
  recordPurchasePaymentAs,
  requestPurchaseAs,
  requestTransferAs,
  revokePurchaseAs,
  unpaidPurchases,
  withdrawPurchaseAs,
} from "@/modules/finance";
import {
  approveBudgetAs,
  createBudgetAs,
  openBudgetAs,
  setBudgetLinesAs,
  submitPrerequestAs,
} from "@/modules/finance/domain/commands";
import { budgetApproval } from "@/modules/finance/schema";
import { appointment } from "@/modules/people/schema";
import { auditLog, outbox } from "@/modules/system/schema";
import { t, tList } from "@/shared/copy";
import { formatExactMoney } from "@/shared/lib/money";
import {
  recordVpFinanceApprovalDate,
  seedAppointment,
  seedApprovedBudgetEvent,
  seedCommittee,
  seedMember,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

// La compra aprobada aparta su saldo y se puede anular (ADR-207, que enmienda la regla 3 de ADR-200):
// lo comprometido cuenta contra el disponible del rubro al pedir otra compra, al aprobarla, al aprobar
// una reasignación y al pagar; una solicitud pendiente no aparta nada. El comité retira la pendiente o
// desiste de la aprobada sin pago, y quien decide por la VP Financiera la anula. ADMIN no anula.

const now = new Date("2026-09-13T15:00:00Z");
const [stale, noteRequired, alreadyPaid, cancelled] = tList("T-5214");

async function fixture({ withVp = true } = {}) {
  const termId = await seedTerm("2026-2");
  const committeeId = await seedCommittee("teatro", "Teatro");
  const other = await seedCommittee("pixel", "Pixel");
  const finance = { personId: await seedMember("finanzas@eafit.edu.co"), ip: null };
  const vp = { personId: await seedMember("vpfin@eafit.edu.co"), ip: null };
  const president = { personId: await seedMember("presi@eafit.edu.co"), ip: null };
  const adminMember = { personId: await seedMember("admin@eafit.edu.co"), ip: null };
  await seedAppointment(president.personId, termId, "PRESIDENT");
  if (withVp) await seedAppointment(vp.personId, termId, "VP_FINANCE");
  const scope = { committeeId };
  const { id: budgetId } = await createBudgetAs(finance, { committeeId, year: 2026 });
  await setBudgetLinesAs(finance, budgetId, {
    lines: [
      { name: "Logística", assigned: 1000, sortOrder: 1 },
      { name: "Alimentación", assigned: 500, sortOrder: 2 },
    ],
  });
  await approveBudgetAs(finance, budgetId, { approver: "STUDENT_DEVELOPMENT", on: "2026-09-01" });
  await recordVpFinanceApprovalDate(budgetId, "2026-09-01");
  await openBudgetAs(finance, budgetId);
  await submitPrerequestAs(finance, { budgetId, month: "2026-09" }, scope);
  const summary = await getBudgetSummary(budgetId);
  const logistica = summary?.rawLines.find((line) => line.name === "Logística")?.id ?? "";
  const alimentacion = summary?.rawLines.find((line) => line.name === "Alimentación")?.id ?? "";
  const purchase = (amount: number, description: string) =>
    requestPurchaseAs(
      finance,
      {
        requestId: createId(),
        budgetId,
        lineId: logistica,
        plannedOn: "2026-09-13",
        amount,
        description,
      },
      scope,
      now,
    );
  const approve = (id: string, who = vp) =>
    decideFinancialApprovalAs(who, id, { decision: "APPROVED" }, now);
  return {
    termId,
    committeeId,
    other,
    finance,
    vp,
    president,
    adminMember,
    scope,
    budgetId,
    logistica,
    alimentacion,
    purchase,
    approve,
  };
}

async function logisticaOf(budgetId: string) {
  return (await getBudgetSummary(budgetId))?.lines.find((line) => line.name === "Logística");
}

async function rowOf(id: string) {
  const [row] = await getDb().select().from(budgetApproval).where(eq(budgetApproval.id, id));
  return row;
}

async function noticesTo(personId: string) {
  const rows = await getDb()
    .select({ payload: outbox.payload })
    .from(outbox)
    .where(eq(outbox.eventType, "notification.requested"));
  return rows
    .map((row) => row.payload as { recipients: { personId: string }[]; title: string })
    .filter((payload) => payload.recipients.some((item) => item.personId === personId))
    .map((payload) => payload.title);
}

async function cancellationsOf(id: string) {
  return getDb()
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entityId, id), eq(auditLog.action, "budget-approval.cancelled")));
}

describe("lo comprometido por las compras aprobadas", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("aparta su saldo al pedir otra compra, al aprobarla, al aprobar una reasignación y no cuenta contra su propio pago", async () => {
    const f = await fixture();
    const a = await f.purchase(600, "Carpas");
    // Pendiente no aparta nada (como en la reasignación, ADR-199 regla 1).
    expect(await logisticaOf(f.budgetId)).toMatchObject({ committed: 0, available: 1000 });
    await f.approve(a.id);
    expect(await logisticaOf(f.budgetId)).toMatchObject({
      spent: 0,
      committed: 600,
      available: 400,
    });
    expect((await getBudgetSummary(f.budgetId))?.totals).toEqual({
      assigned: 1500,
      spent: 0,
      committed: 600,
      available: 900,
    });
    // Al pedir otra compra: lo aprobado y sin pagar ya no está disponible.
    await expect(f.purchase(600, "Sonido")).rejects.toThrow(
      t("T-2196", { rubro: "Logística", monto: formatExactMoney(400) }),
    );
    // Dos pendientes que juntas superan lo que queda se pueden pedir: ninguna aparta.
    const c = await f.purchase(300, "Luces");
    const d = await f.purchase(400, "Tarima");
    await f.approve(c.id);
    // Al aprobar se vuelve a comprobar con lo comprometido, y el mensaje dice cuánto queda.
    await expect(f.approve(d.id)).rejects.toThrow(
      t("T-2196", { rubro: "Logística", monto: formatExactMoney(100) }),
    );
    expect((await rowOf(d.id))?.status).toBe("PENDING");
    // La VP sí puede rechazarla con motivo.
    await decideFinancialApprovalAs(
      f.vp,
      d.id,
      { decision: "REJECTED", note: "No alcanza el rubro" },
      now,
    );
    // Al aprobar una reasignación que saca plata del rubro.
    const event = await seedApprovedBudgetEvent({
      committeeId: f.committeeId,
      budgetId: f.budgetId,
      title: "Obra",
      eventOn: "2026-09-30",
      decidedAt: now,
    });
    const transfer = await requestTransferAs(
      f.finance,
      {
        budgetId: f.budgetId,
        fromLineId: f.logistica,
        toLineId: f.alimentacion,
        amount: 100,
        reason: "Refrigerios de la obra",
        approvalId: event.id,
      },
      f.scope,
      now,
    );
    const e = await f.purchase(100, "Cinta");
    await f.approve(e.id);
    await expect(f.approve(transfer.id)).rejects.toThrow(
      t("T-2196", { rubro: "Logística", monto: formatExactMoney(0) }),
    );
    expect((await getBudgetSummary(f.budgetId))?.transfers).toHaveLength(0);
    // Al pagar, lo apartado por esa misma compra no cuenta contra ella.
    await recordPurchasePaymentAs(
      f.finance,
      { budgetId: f.budgetId, purchaseId: a.id, paidOn: "2026-09-13" },
      f.scope,
      now,
    );
    expect(await logisticaOf(f.budgetId)).toMatchObject({
      spent: 600,
      committed: 400,
      available: 0,
    });
  });

  it("los mensajes de disponible y propuestas muestran enteros sin centavos y decimales con dos dígitos sin alterar el cálculo exacto", async () => {
    const f = await fixture();
    const whole = await f.purchase(600, "Carpas");
    await f.approve(whole.id);
    // Disponible entero: "$ 400", sin coma ni ",00".
    await expect(f.purchase(500, "Exceso entero")).rejects.toThrow(/\$\s*400(?!,)/);

    const fractional = await f.purchase(100.5, "Cables");
    await f.approve(fractional.id);
    expect(await logisticaOf(f.budgetId)).toMatchObject({
      committed: 700.5,
      available: 299.5,
    });
    // Disponible con centavos: "$ 299,50" (dos decimales exactos).
    await expect(f.purchase(300, "Exceso con centavos")).rejects.toThrow(/\$\s*299,50\b/);
  });
});

describe("anular una compra", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("el comité retira la pendiente con motivo: sale de la Mesa, no se decide ni se paga, avisa a la VP y repetirlo no cambia nada", async () => {
    const f = await fixture();
    const p = await f.purchase(300, "Luces");
    const input = { budgetId: f.budgetId, purchaseId: p.id, note: "" };
    await expect(withdrawPurchaseAs(f.finance, input, f.scope, now)).rejects.toThrow(noteRequired);
    await expect(
      withdrawPurchaseAs(
        f.finance,
        { ...input, note: "Ya no hace falta" },
        { committeeId: f.other },
        now,
      ),
    ).rejects.toThrow(t("T-032"));
    await expect(
      desistPurchaseAs(f.finance, { ...input, note: "Mal botón" }, f.scope, now),
    ).rejects.toThrow(stale);
    await withdrawPurchaseAs(f.finance, { ...input, note: "Ya no hace falta" }, f.scope, now);
    await withdrawPurchaseAs(f.finance, { ...input, note: "Ya no hace falta" }, f.scope, now);
    expect(await rowOf(p.id)).toMatchObject({
      status: "PENDING",
      cancellation: "WITHDRAWN",
      cancelledById: f.finance.personId,
      cancelledAs: null,
      cancellationNote: "Ya no hace falta",
      cancelledAt: now,
    });
    expect(await cancellationsOf(p.id)).toHaveLength(1);
    expect((await pendingFinancialApprovals()).map((row) => row.id)).not.toContain(p.id);
    await expect(f.approve(p.id)).rejects.toThrow(cancelled);
    await expect(
      recordPurchasePaymentAs(
        f.finance,
        { budgetId: f.budgetId, purchaseId: p.id, paidOn: "2026-09-13" },
        f.scope,
        now,
      ),
    ).rejects.toThrow(cancelled);
    expect(await noticesTo(f.vp.personId)).toContain(tList("T-5213")[0]);
  });

  it("el comité desiste de la aprobada sin pago con motivo: libera lo apartado y avisa a la VP", async () => {
    const f = await fixture();
    const p = await f.purchase(600, "Carpas");
    const input = { budgetId: f.budgetId, purchaseId: p.id, note: "Se canceló la función" };
    await expect(desistPurchaseAs(f.finance, input, f.scope, now)).rejects.toThrow(stale);
    await f.approve(p.id);
    await expect(withdrawPurchaseAs(f.finance, input, f.scope, now)).rejects.toThrow(stale);
    expect(await logisticaOf(f.budgetId)).toMatchObject({ committed: 600, available: 400 });
    await desistPurchaseAs(f.finance, input, f.scope, now);
    await desistPurchaseAs(f.finance, input, f.scope, now);
    expect(await logisticaOf(f.budgetId)).toMatchObject({ committed: 0, available: 1000 });
    expect(await rowOf(p.id)).toMatchObject({
      status: "APPROVED",
      decidedById: f.vp.personId,
      cancellation: "CANCELLED",
      cancellationNote: "Se canceló la función",
    });
    expect(await cancellationsOf(p.id)).toHaveLength(1);
    expect((await unpaidPurchases()).map((row) => row.id)).not.toContain(p.id);
    expect(await noticesTo(f.vp.personId)).toContain(tList("T-5213")[1]);
    // El historial del presupuesto conserva la decisión y, aparte, quién desistió y cuándo.
    const history = (await getBudgetSummary(f.budgetId))?.financialApprovals ?? [];
    expect(history.find((row) => row.id === p.id)).toMatchObject({
      cancellation: "CANCELLED",
      cancelledByName: expect.any(String),
    });
  });

  it("quien decide por la VP Financiera anula la aprobada sin pago con motivo; ADMIN y la Presidencia con VP titular no; una pagada no se anula", async () => {
    const f = await fixture();
    const p = await f.purchase(600, "Carpas");
    await f.approve(p.id);
    expect((await unpaidPurchases()).map((row) => row.id)).toContain(p.id);
    const vpOnly = t("T-5088", { cargo: "Vicepresidencia Financiera" });
    for (const who of [{ personId: null, ip: null }, f.adminMember, f.president, f.finance])
      await expect(
        revokePurchaseAs(who, p.id, { note: "Error de digitación" }, now),
      ).rejects.toThrow(vpOnly);
    await expect(revokePurchaseAs(f.vp, p.id, { note: "" }, now)).rejects.toThrow(noteRequired);
    await revokePurchaseAs(f.vp, p.id, { note: "El proveedor no está en la lista" }, now);
    await revokePurchaseAs(f.vp, p.id, { note: "El proveedor no está en la lista" }, now);
    await expect(revokePurchaseAs(f.vp, p.id, { note: "Otro motivo" }, now)).rejects.toThrow(stale);
    expect(await rowOf(p.id)).toMatchObject({
      status: "APPROVED",
      cancellation: "REVOKED",
      cancelledById: f.vp.personId,
      cancelledAs: "HOLDER",
      cancellationNote: "El proveedor no está en la lista",
    });
    expect(await cancellationsOf(p.id)).toHaveLength(1);
    expect(await logisticaOf(f.budgetId)).toMatchObject({ committed: 0, available: 1000 });
    expect(await noticesTo(f.finance.personId)).toContain(tList("T-5213")[2]);
    await expect(
      recordPurchasePaymentAs(
        f.finance,
        { budgetId: f.budgetId, purchaseId: p.id, paidOn: "2026-09-13" },
        f.scope,
        now,
      ),
    ).rejects.toThrow(cancelled);

    const paid = await f.purchase(200, "Cinta");
    await f.approve(paid.id);
    await recordPurchasePaymentAs(
      f.finance,
      { budgetId: f.budgetId, purchaseId: paid.id, paidOn: "2026-09-13" },
      f.scope,
      now,
    );
    await expect(revokePurchaseAs(f.vp, paid.id, { note: "Tarde" }, now)).rejects.toThrow(
      alreadyPaid,
    );
    await expect(
      desistPurchaseAs(
        f.finance,
        { budgetId: f.budgetId, purchaseId: paid.id, note: "Tarde" },
        f.scope,
        now,
      ),
    ).rejects.toThrow(alreadyPaid);
    expect((await rowOf(paid.id))?.cancellation).toBeNull();
  });

  it("sin VP Financiera en funciones, la Presidencia anula y queda que lo hizo supliendo", async () => {
    const f = await fixture({ withVp: false });
    const p = await f.purchase(600, "Carpas");
    await f.approve(p.id, f.president);
    await revokePurchaseAs(f.president, p.id, { note: "El evento se aplazó" }, now);
    expect(await rowOf(p.id)).toMatchObject({ cancellation: "REVOKED", cancelledAs: "PRESIDENCY" });
    // La VP que asume después no la vuelve a anular.
    await seedAppointment(f.vp.personId, f.termId, "VP_FINANCE");
    await expect(revokePurchaseAs(f.vp, p.id, { note: "Otra vez" }, now)).rejects.toThrow(stale);
    await getDb().delete(appointment).where(eq(appointment.personId, f.vp.personId));
  });
});
