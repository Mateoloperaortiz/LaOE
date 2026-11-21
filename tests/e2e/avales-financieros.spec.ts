import { expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  APPROVERS,
  decideFinancialApprovalAs,
  getBudgetSummary,
  listContracts,
  requestBudgetApprovalAs,
  requestPurchaseAs,
} from "@/modules/finance";
import {
  approveBudgetAs,
  createBudgetAs,
  openBudgetAs,
  setBudgetLinesAs,
  submitPrerequestAs,
} from "@/modules/finance/domain/commands";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { person } from "@/modules/people/schema";
import { deleteObject } from "@/shared/adapters/storage";
import { t, tLabels, tList } from "@/shared/copy";
import { formatExactMoney } from "@/shared/lib/money";
import { seedAppointment, seedApprovedBudgetEvent, seedCommittee, seedTerm } from "../factories";
import { E2E_CALENDAR } from "./calendar";
import { test } from "./fixtures";
import { E2E_MEMBER_EMAIL } from "./global-setup";

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("el comité adjunta el contrato y los dos respaldos y la VP registra su firma desde la Mesa", async ({
  page,
  browser,
}) => {
  await appointVp();
  const committeeId = await seedCommittee("teatro-contratos", "Teatro de contratos");
  const fields = tList("T-5171");
  const fileLabels = tList("T-5172");
  const slots = ["contract", "legal", "coordinator"] as const;
  const title = "Contrato de escenario sintético";
  await page.goto("/admin/comites/teatro-contratos?area=finanzas");
  const section = page.getByRole("region", { name: fields[0], exact: true });
  await section.getByLabel(fields[1], { exact: true }).fill(title);
  await section.getByLabel(fields[2], { exact: true }).fill("Proveedor sintético");
  await section.getByLabel(fields[3], { exact: true }).fill("10800");
  for (const [index, slot] of slots.entries()) {
    await section.getByLabel(fileLabels[index] ?? "", { exact: true }).setInputFiles({
      name: `${slot}.pdf`,
      mimeType: "application/pdf",
      buffer: Buffer.from(`%PDF-1.4\nRespaldo sintético de ${slot}\n%%EOF`),
    });
  }
  const scope = { committeeId };
  try {
    await section.getByRole("button", { name: fields[4], exact: true }).click();
    await expect(page.getByRole("status")).toContainText(tList("T-5175")[2]);
    const context = await browser.newContext({ storageState: "tests/e2e/.auth/member.json" });
    const vp = await context.newPage();
    const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    await vp.goto(new URL("/admin/mesa", page.url()).href);
    await vp.getByRole("link").filter({ hasText: title }).click();
    for (const [index, slot] of slots.entries()) {
      const href = await vp
        .getByRole("link", { name: `${fileLabels[index]} · ${slot}.pdf`, exact: true })
        .getAttribute("href");
      if (!href) throw new Error("Falta el enlace al archivo");
      const url = new URL(href, page.url()).href;
      const response = await vp.request.get(url);
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain(`Respaldo sintético de ${slot}`);
      expect(response.headers()["content-disposition"]).toContain("attachment");
      expect((await visitor.request.get(url, { maxRedirects: 0 })).status()).toBe(401);
    }
    await visitor.close();
    await vp.getByRole("button", { name: fields[5], exact: true }).click();
    await expect(vp).toHaveURL(/guardado=1/);
    await page.reload();
    await expect(section).toContainText(tList("T-5173")[1]);
    expect((await listContracts(scope))[0]).toMatchObject({
      title,
      status: "APPROVED",
      decidedSeat: "VP_FINANCE",
    });
    await context.close();
  } finally {
    for (const row of await listContracts(scope)) {
      await Promise.all(
        slots.map((slot) =>
          deleteObject(`contracts/files/${row.id}/${slot}/${row.files[slot].digest}`),
        ),
      );
    }
  }
});

const year = Number(E2E_CALENDAR.day.slice(0, 4));
const operator = { personId: null, ip: null };
async function appointVp() {
  const [vp] = await getDb()
    .select({ id: person.id, fullName: person.fullName })
    .from(person)
    .where(eq(person.email, E2E_MEMBER_EMAIL));
  if (!vp) throw new Error("Falta la identidad de la VP");
  await seedAppointment(vp.id, await seedTerm(), "VP_FINANCE");
  return vp;
}
/** ADMIN prepara el ordinario y anota Desarrollo Estudiantil; la VP decide su aval (ADR-208). */
async function openOrdinary(
  committeeId: string,
  vpId: string,
  lines: { name: string; assigned: number }[],
) {
  const { id } = await createBudgetAs(operator, {
    committeeId,
    year,
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(operator, id, { lines });
  await approveBudgetAs(operator, id, { approver: "STUDENT_DEVELOPMENT", on: E2E_CALENDAR.day });
  const ordinary = await requestBudgetApprovalAs(operator, id, { committeeId });
  await decideFinancialApprovalAs({ personId: vpId, ip: null }, ordinary.id, {
    decision: "APPROVED",
  });
  await openBudgetAs(operator, id);
  return id;
}
async function approveFromDesk(vp: Page, origin: string, name: string) {
  await vp.goto(new URL("/admin/mesa", origin).href);
  await vp.getByRole("link").filter({ hasText: name }).click();
  await vp.getByRole("button", { name: tList("T-5086")[0], exact: true }).click();
  await expect(vp).toHaveURL(/guardado=1/);
}

test("el comité solicita la reasignación y los saldos cambian cuando la VP la aprueba en su Mesa", async ({
  page,
  browser,
}) => {
  const vp = await appointVp();
  const committeeId = await seedCommittee("teatro-finanzas", "Teatro financiero");
  const id = await openOrdinary(committeeId, vp.id, [
    { name: "Luces", assigned: 100 },
    { name: "Sonido", assigned: 25 },
  ]);
  const eventOn = `${year}-12-31`;
  const event = await seedApprovedBudgetEvent({
    committeeId,
    budgetId: id,
    title: "Cierre teatral",
    eventOn,
    decidedAt: new Date(),
  });
  await page.goto("/admin/comites/teatro-finanzas?area=finanzas");
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: t("T-2193"), exact: true }) });
  const [from, to, amount, reason] = tList("T-2195");
  const eventSelector = form.getByLabel(t("T-2334"), { exact: true });
  if (E2E_CALENDAR.day === eventOn) {
    // Al cierre del año ya no queda un evento futuro de este presupuesto por seleccionar.
    await expect(eventSelector.locator("option")).toHaveCount(1);
    return;
  }
  await form.getByLabel(from, { exact: true }).selectOption({ label: "Luces" });
  await form.getByLabel(to, { exact: true }).selectOption({ label: "Sonido" });
  await form.getByLabel(amount, { exact: true }).fill("40");
  await form.getByLabel(reason, { exact: true }).fill("Cubrir el sonido de la obra");
  await eventSelector.selectOption(event.id);
  await form.getByRole("button", { name: t("T-2193"), exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-2199"));
  expect((await getBudgetSummary(id))?.transfers).toHaveLength(0);
  const context = await browser.newContext({ storageState: "tests/e2e/.auth/member.json" });
  await approveFromDesk(await context.newPage(), page.url(), "Luces → Sonido");
  await page.reload();
  const history = page.getByRole("region", { name: tList("T-5159")[0] });
  await expect(history).toContainText("Aprobado");
  // El expediente enseña quién decidió y en nombre de qué cargo (ADR-195 regla 1).
  await expect(history).toContainText(
    `${vp.fullName} · ${tLabels("T-444", APPOINTMENT_KINDS).VP_FINANCE}`,
  );
  expect((await getBudgetSummary(id))?.lines.map((line) => line.available)).toEqual([60, 65]);
  await context.close();
});

test("el presupuesto extraordinario recibe el aval de la VP y la aprobación de Desarrollo Estudiantil antes de abrir", async ({
  page,
  browser,
}) => {
  await appointVp();
  const committeeId = await seedCommittee("musica-finanzas", "Música");
  const { id } = await createBudgetAs(operator, {
    committeeId,
    year,
    kind: "EXTRAORDINARY",
    title: "Función adicional",
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(operator, id, { lines: [{ name: "Escenario", assigned: 800 }] });
  await page.goto(`/admin/presupuestos/${id}`);
  const [heading, ask] = tList("T-5159");
  await page.getByRole("button", { name: ask, exact: true }).click();
  const history = page.getByRole("region", { name: heading, exact: true });
  await expect(history).toContainText("Pendiente");
  const context = await browser.newContext({ storageState: "tests/e2e/.auth/member.json" });
  await approveFromDesk(await context.newPage(), page.url(), "Función adicional");
  await page.reload();
  await expect(history).toContainText("Aprobado");
  const [register, open] = tList("T-2303");
  await page.getByRole("button", { name: open, exact: true }).click();
  expect((await getBudgetSummary(id))?.budget.status).toBe("DRAFT");
  await page.getByRole("button", { name: register, exact: true }).click();
  await page.getByRole("button", { name: open, exact: true }).click();
  await expect(page.getByRole("button", { name: tList("T-2303")[2], exact: true })).toBeVisible();
  expect((await getBudgetSummary(id))?.budget.status).toBe("OPEN");
  await context.close();
});

test("la compra aprobada aparta su saldo y la VP la anula desde Avales; ADMIN solo no la anula", async ({
  page,
  browser,
}) => {
  const vp = await appointVp();
  const committeeId = await seedCommittee("teatro-compras", "Teatro de compras");
  const scope = { committeeId };
  const id = await openOrdinary(committeeId, vp.id, [{ name: "Logística", assigned: 1000 }]);
  await submitPrerequestAs(operator, { budgetId: id, month: E2E_CALENDAR.day.slice(0, 7) }, scope);
  const [line] = (await getBudgetSummary(id))?.rawLines ?? [];
  if (!line) throw new Error("Falta el rubro");
  const purchase = await requestPurchaseAs(
    operator,
    {
      budgetId: id,
      lineId: line.id,
      plannedOn: E2E_CALENDAR.day,
      amount: 600,
      description: "Carpas de la obra",
    },
    scope,
  );
  await decideFinancialApprovalAs({ personId: vp.id, ip: null }, purchase.id, {
    decision: "APPROVED",
  });

  // El comité ve lo comprometido por rubro y el disponible ya neto (ADR-207).
  // Los montos enteros salen sin centavos (ADR-210).
  await page.goto("/admin/comites/teatro-compras?area=finanzas");
  const row = page.getByRole("row").filter({ hasText: "Logística" });
  await expect(row).toContainText(formatExactMoney(600));
  await expect(row).toContainText(formatExactMoney(400));
  await expect(row).not.toContainText(",");
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: t("T-2192"), exact: true }) });
  const [, , amount, description] = tList("T-2194");
  await form.getByLabel(amount, { exact: true }).fill("600");
  await form.getByLabel(description, { exact: true }).fill("Sonido de la obra");
  await form.getByRole("button", { name: t("T-2192"), exact: true }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText: t("T-2196", { rubro: "Logística", monto: formatExactMoney(400) }),
    }),
  ).toBeVisible();

  // ADMIN ve la compra en Avales y no la anula: lo decide la VP Financiera.
  const [, , revoke, motivo] = tList("T-5212");
  const vpLabel = tLabels("T-444", APPOINTMENT_KINDS).VP_FINANCE;
  await page.goto(`/admin/avales?finanzas=${purchase.id}`);
  await expect(page.getByText(tList("T-5086")[3].replace("{cargo}", vpLabel))).toBeVisible();
  await expect(page.getByRole("button", { name: revoke, exact: true })).toHaveCount(0);

  // La VP la anula con su motivo y el saldo vuelve al rubro.
  const context = await browser.newContext({ storageState: "tests/e2e/.auth/member.json" });
  const desk = await context.newPage();
  await desk.goto(new URL(`/admin/avales?finanzas=${purchase.id}`, page.url()).href);
  await desk.getByLabel(motivo, { exact: true }).fill("El proveedor no está en la lista");
  await desk.getByRole("button", { name: revoke, exact: true }).click();
  await expect(desk).toHaveURL(/guardado=1/);
  await context.close();
  await page.goto("/admin/comites/teatro-compras?area=finanzas");
  const history = page.getByRole("region", { name: tList("T-5159")[0], exact: true });
  const [, , anulada] = tList("T-5211");
  await expect(history).toContainText(`${anulada} · ${vp.fullName} · ${vpLabel}`);
  await expect(history).toContainText("El proveedor no está en la lista");
  await expect(row).toContainText(formatExactMoney(1000));
  expect((await getBudgetSummary(id))?.totals).toMatchObject({ committed: 0, available: 1000 });

  // El comité retira con motivo la solicitud que todavía nadie decidió.
  await form.getByLabel(amount, { exact: true }).fill("100");
  await form.getByLabel(description, { exact: true }).fill("Cinta de la obra");
  await form.getByRole("button", { name: t("T-2192"), exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-2198"));
  const pending = history.getByRole("listitem").filter({ hasText: "Cinta de la obra" });
  await pending.getByLabel(motivo, { exact: true }).fill("Ya la donaron");
  await pending.getByRole("button", { name: tList("T-5212")[0], exact: true }).click();
  await expect(page.getByRole("status")).toContainText(tList("T-5215")[0]);
  await expect(pending).toContainText(tList("T-5211")[0]);

  // Una compra con centavos muestra sus dos decimales ("$ 25,50") en el historial (ADR-210).
  await form.getByLabel(amount, { exact: true }).fill("25.5");
  await form.getByLabel(description, { exact: true }).fill("Tornillos de la obra");
  await form.getByRole("button", { name: t("T-2192"), exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-2198"));
  await expect(
    history.getByRole("listitem").filter({ hasText: "Tornillos de la obra" }),
  ).toContainText(formatExactMoney(25.5));
});

test("ADMIN prepara el presupuesto ordinario y la VP Financiera decide su aval; abierto no cambia montos", async ({
  page,
  browser,
}) => {
  const vp = await appointVp();
  const committeeId = await seedCommittee("danza-finanzas", "Danza financiera");
  const { id } = await createBudgetAs(operator, {
    committeeId,
    year,
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(operator, id, { lines: [{ name: "Vestuario", assigned: 700 }] });
  await page.goto(`/admin/presupuestos/${id}`);
  // ADMIN solo anota Desarrollo Estudiantil: la aprobación de la VP ya no se registra aquí.
  const [register, open, close, , saveLines] = tList("T-2303");
  const [whoApproves] = tList("T-2312");
  const approvers = tLabels("T-2304", APPROVERS);
  await expect(page.getByText(t("T-5217"))).toBeVisible();
  const select = page.getByLabel(whoApproves ?? "", { exact: true });
  await expect(select.locator("option")).toHaveText([approvers.STUDENT_DEVELOPMENT]);
  await page.getByRole("button", { name: register, exact: true }).click();
  await expect(page).toHaveURL(/guardado=1/);
  await page.getByRole("button", { name: open, exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: t("T-2290") })).toBeVisible();
  expect((await getBudgetSummary(id))?.budget.status).toBe("DRAFT");

  // ADMIN pide el aval con la misma acción que el extraordinario y la VP lo decide en su Mesa.
  const [heading, ask] = tList("T-5159");
  await page.getByRole("button", { name: ask, exact: true }).click();
  const history = page.getByRole("region", { name: heading, exact: true });
  await expect(history).toContainText("Pendiente");
  const context = await browser.newContext({ storageState: "tests/e2e/.auth/member.json" });
  await approveFromDesk(await context.newPage(), page.url(), t("T-5216", { año: year }));
  await context.close();
  await page.reload();
  await expect(history).toContainText(
    `${vp.fullName} · ${tLabels("T-444", APPOINTMENT_KINDS).VP_FINANCE}`,
  );
  await page.getByRole("button", { name: open, exact: true }).click();
  await expect(page.getByRole("button", { name: close, exact: true })).toBeVisible();
  expect((await getBudgetSummary(id))?.budget).toMatchObject({
    status: "OPEN",
    vpFinanceApprovedOn: E2E_CALENDAR.day,
  });

  // Abierto, el monto aprobado no cambia: se remite a la reasignación o a un extraordinario.
  await expect(page.getByText(t("T-5164"))).toBeVisible();
  await page
    .getByLabel(tList("T-2203")[1] ?? "", { exact: true })
    .first()
    .fill("900");
  await page.getByRole("button", { name: saveLines, exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: t("T-5164") })).toBeVisible();
  expect((await getBudgetSummary(id))?.totals.assigned).toBe(700);
});
