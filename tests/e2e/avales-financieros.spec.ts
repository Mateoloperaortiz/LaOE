import { expect, type Page } from "@playwright/test";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  APPROVERS,
  decideBudgetApprovalAs,
  getBudgetSummary,
  listContracts,
  requestBudgetDraftApprovalAs,
  requestPurchaseAs,
} from "@/modules/finance";
import {
  approveBudgetAs,
  createBudgetAs,
  openBudgetAs,
  setBudgetLinesAs,
} from "@/modules/finance/domain/budgets";
import { submitPrerequestAs } from "@/modules/finance/domain/movements";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { deleteObject } from "@/shared/adapters/storage";
import { t, tLabels, tList } from "@/shared/copy";
import { formatExactMoney } from "@/shared/lib/money";
import { seedAppointment, seedApprovedBudgetEvent, seedCommittee, seedTerm } from "../factories";
import { E2E_CALENDAR } from "./calendar";
import { test } from "./fixtures";
import { memberPerson } from "./identities";
import { openAs } from "./sessions";

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("el comité adjunta el contrato y los dos respaldos y la VP registra su firma desde la Mesa", async ({
  page,
  browser,
}) => {
  await appointVp();
  const committeeId = await seedCommittee("teatro-contratos", "Teatro de contratos");
  const fields = tList("T-5171");
  const slots = ["contract", "legal", "coordinator"] as const;
  const fileLabels = tLabels("T-5172", slots);
  const title = "Contrato de escenario sintético";
  await page.goto("/admin/comites/teatro-contratos?area=finanzas");
  const section = page.getByRole("region", { name: fields[0], exact: true });
  await section.getByLabel(fields[1], { exact: true }).fill(title);
  await section.getByLabel(fields[2], { exact: true }).fill("Proveedor sintético");
  await section.getByLabel(fields[3], { exact: true }).fill("10800");
  for (const slot of slots) {
    await section.getByLabel(fileLabels[slot], { exact: true }).setInputFiles({
      name: `${slot}.pdf`,
      mimeType: "application/pdf",
      buffer: Buffer.from(`%PDF-1.4\nRespaldo sintético de ${slot}\n%%EOF`),
    });
  }
  const scope = { committeeId };
  try {
    await section.getByRole("button", { name: fields[4], exact: true }).click();
    await expect(page.getByRole("status")).toContainText(tList("T-5175")[2]);
    const vp = await openAs(browser, "member");
    const visitor = await openAs(browser, "visitor");
    await vp.goto(new URL("/admin/mesa", page.url()).href);
    await vp.getByRole("link").filter({ hasText: title }).click();
    for (const slot of slots) {
      const href = await vp
        .getByRole("link", { name: `${fileLabels[slot]} · ${slot}.pdf`, exact: true })
        .getAttribute("href");
      if (!href) throw new Error("Falta el enlace al archivo");
      const url = new URL(href, page.url()).href;
      const response = await vp.request.get(url);
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain(`Respaldo sintético de ${slot}`);
      expect(response.headers()["content-disposition"]).toContain("attachment");
      expect((await visitor.request.get(url, { maxRedirects: 0 })).status()).toBe(401);
    }
    await vp.getByRole("button", { name: fields[5], exact: true }).click();
    await expect(vp).toHaveURL(/guardado=1/);
    await page.reload();
    await expect(section).toContainText(tList("T-5173")[1]);
    expect((await listContracts(scope))[0]).toMatchObject({
      title,
      status: "APPROVED",
      decidedSeat: "VP_FINANCE",
    });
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
const vpLabel = tLabels("T-444", APPOINTMENT_KINDS).VP_FINANCE;

async function appointVp() {
  const vp = await memberPerson();
  await seedAppointment(vp.id, await seedTerm(), "VP_FINANCE");
  return vp;
}
/** ADMIN prepara el ordinario y anota Desarrollo Estudiantil; la VP decide su aval (ADR-208). */
async function openOrdinary(
  committeeId: string,
  vpId: string,
  lines: { name: string; assigned: number }[],
) {
  const { id } = await createBudgetAs(SYSTEM_ACTOR, {
    committeeId,
    year,
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(SYSTEM_ACTOR, id, { lines });
  await approveBudgetAs(SYSTEM_ACTOR, id, {
    approver: "STUDENT_DEVELOPMENT",
    on: E2E_CALENDAR.day,
  });
  const ordinary = await requestBudgetDraftApprovalAs(SYSTEM_ACTOR, id, { committeeId });
  await decideBudgetApprovalAs({ personId: vpId, ip: null }, ordinary.id, {
    decision: "APPROVED",
  });
  await openBudgetAs(SYSTEM_ACTOR, id);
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
  const eventOn = `${year}-12-31`;
  test.skip(
    E2E_CALENDAR.day === eventOn,
    "Reasignar exige un evento futuro del mismo año: el 31 de diciembre ya no hay ninguno",
  );
  const vp = await appointVp();
  const committeeId = await seedCommittee("teatro-finanzas", "Teatro financiero");
  const id = await openOrdinary(committeeId, vp.id, [
    { name: "Luces", assigned: 100 },
    { name: "Sonido", assigned: 25 },
  ]);
  const seedBudgetEvent = (title: string, on: string) =>
    seedApprovedBudgetEvent({
      committeeId,
      budgetId: id,
      title,
      eventOn: on,
      decidedAt: new Date(),
    });
  const event = await seedBudgetEvent("Cierre teatral", eventOn);
  await seedBudgetEvent("Función de hoy", E2E_CALENDAR.day);
  await page.goto("/admin/comites/teatro-finanzas?area=finanzas");
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: t("T-2193"), exact: true }) });
  const [from, to, amount, reason] = tList("T-2195");
  const eventSelector = form.getByLabel(t("T-2334"), { exact: true });
  // La opción en blanco y el evento futuro: el de hoy ya no respalda una reasignación.
  await expect(eventSelector.locator("option")).toHaveCount(2);
  await form.getByLabel(from, { exact: true }).selectOption({ label: "Luces" });
  await form.getByLabel(to, { exact: true }).selectOption({ label: "Sonido" });
  await form.getByLabel(amount, { exact: true }).fill("40");
  await form.getByLabel(reason, { exact: true }).fill("Cubrir el sonido de la obra");
  await eventSelector.selectOption(event.id);
  await form.getByRole("button", { name: t("T-2193"), exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-2199"));
  expect((await getBudgetSummary(id))?.transfers).toHaveLength(0);
  await approveFromDesk(await openAs(browser, "member"), page.url(), "Luces → Sonido");
  await page.reload();
  const history = page.getByRole("region", { name: tList("T-5159")[0] });
  await expect(history).toContainText("Aprobado");
  // El expediente enseña quién decidió y en nombre de qué cargo (ADR-195).
  await expect(history).toContainText(`${vp.fullName} · ${vpLabel}`);
  expect((await getBudgetSummary(id))?.lines.map((line) => line.available)).toEqual([60, 65]);
});

test("el presupuesto extraordinario recibe el aval de la VP y la aprobación de Desarrollo Estudiantil antes de abrir", async ({
  page,
  browser,
}) => {
  await appointVp();
  const committeeId = await seedCommittee("musica-finanzas", "Música");
  const { id } = await createBudgetAs(SYSTEM_ACTOR, {
    committeeId,
    year,
    kind: "EXTRAORDINARY",
    title: "Función adicional",
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(SYSTEM_ACTOR, id, { lines: [{ name: "Escenario", assigned: 800 }] });
  await page.goto(`/admin/presupuestos/${id}`);
  const [heading, ask] = tList("T-5159");
  await page.getByRole("button", { name: ask, exact: true }).click();
  const history = page.getByRole("region", { name: heading, exact: true });
  await expect(history).toContainText("Pendiente");
  await approveFromDesk(await openAs(browser, "member"), page.url(), "Función adicional");
  await page.reload();
  await expect(history).toContainText("Aprobado");
  const [register, open] = tList("T-2303");
  await page.getByRole("button", { name: open, exact: true }).click();
  expect((await getBudgetSummary(id))?.budget.status).toBe("DRAFT");
  await page.getByRole("button", { name: register, exact: true }).click();
  await page.getByRole("button", { name: open, exact: true }).click();
  await expect(page.getByRole("button", { name: tList("T-2303")[2], exact: true })).toBeVisible();
  expect((await getBudgetSummary(id))?.budget.status).toBe("OPEN");
});

test("la compra aprobada aparta su saldo y la VP la anula desde Avales; ADMIN solo no la anula", async ({
  page,
  browser,
}) => {
  const vp = await appointVp();
  const committeeId = await seedCommittee("teatro-compras", "Teatro de compras");
  const scope = { committeeId };
  const id = await openOrdinary(committeeId, vp.id, [{ name: "Logística", assigned: 1000 }]);
  await submitPrerequestAs(
    SYSTEM_ACTOR,
    { budgetId: id, month: E2E_CALENDAR.day.slice(0, 7) },
    scope,
  );
  const [line] = (await getBudgetSummary(id))?.rawLines ?? [];
  if (!line) throw new Error("Falta el rubro");
  const purchase = await requestPurchaseAs(
    SYSTEM_ACTOR,
    {
      budgetId: id,
      lineId: line.id,
      plannedOn: E2E_CALENDAR.day,
      amount: 600,
      description: "Carpas de la obra",
    },
    scope,
  );
  await decideBudgetApprovalAs({ personId: vp.id, ip: null }, purchase.id, {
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
  const [, , revoke, reason] = tList("T-5212");
  await page.goto(`/admin/avales?finanzas=${purchase.id}`);
  await expect(page.getByText(tList("T-5086")[3].replace("{cargo}", vpLabel))).toBeVisible();
  await expect(page.getByRole("button", { name: revoke, exact: true })).toHaveCount(0);
  const desk = await openAs(browser, "member");
  await desk.goto(new URL(`/admin/avales?finanzas=${purchase.id}`, page.url()).href);
  await desk.getByLabel(reason, { exact: true }).fill("El proveedor no está en la lista");
  await desk.getByRole("button", { name: revoke, exact: true }).click();
  await expect(desk).toHaveURL(/guardado=1/);
  await page.goto("/admin/comites/teatro-compras?area=finanzas");
  const history = page.getByRole("region", { name: tList("T-5159")[0], exact: true });
  const [, , cancelledLabel] = tList("T-5211");
  await expect(history).toContainText(`${cancelledLabel} · ${vp.fullName} · ${vpLabel}`);
  await expect(history).toContainText("El proveedor no está en la lista");
  await expect(row).toContainText(formatExactMoney(1000));
  expect((await getBudgetSummary(id))?.totals).toMatchObject({ committed: 0, available: 1000 });

  // El comité retira con motivo la solicitud que todavía nadie decidió.
  await form.getByLabel(amount, { exact: true }).fill("100");
  await form.getByLabel(description, { exact: true }).fill("Cinta de la obra");
  await form.getByRole("button", { name: t("T-2192"), exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-2198"));
  const pending = history.getByRole("listitem").filter({ hasText: "Cinta de la obra" });
  await pending.getByLabel(reason, { exact: true }).fill("Ya la donaron");
  await pending.getByRole("button", { name: tList("T-5212")[0], exact: true }).click();
  await expect(page.getByRole("status")).toContainText(tList("T-5215")[0]);
  await expect(pending).toContainText(tList("T-5211")[0]);

  // Una compra con centavos muestra sus dos decimales ("$ 25,50") en el historial.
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
  const { id } = await createBudgetAs(SYSTEM_ACTOR, {
    committeeId,
    year,
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(SYSTEM_ACTOR, id, { lines: [{ name: "Vestuario", assigned: 700 }] });
  await page.goto(`/admin/presupuestos/${id}`);
  // ADMIN solo anota Desarrollo Estudiantil: la aprobación de la VP no se registra aquí.
  const [register, open, close, , saveLines] = tList("T-2303");
  const [whoApproves] = tList("T-2312");
  const approvers = tLabels("T-2304", APPROVERS);
  await expect(page.getByText(t("T-5217"))).toBeVisible();
  const select = page.getByLabel(whoApproves, { exact: true });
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
  await approveFromDesk(await openAs(browser, "member"), page.url(), t("T-5216", { año: year }));
  await page.reload();
  await expect(history).toContainText(`${vp.fullName} · ${vpLabel}`);
  await page.getByRole("button", { name: open, exact: true }).click();
  await expect(page.getByRole("button", { name: close, exact: true })).toBeVisible();
  expect((await getBudgetSummary(id))?.budget).toMatchObject({
    status: "OPEN",
    vpFinanceApprovedOn: E2E_CALENDAR.day,
  });

  // Abierto, el monto aprobado no cambia: se remite a la reasignación o a un extraordinario.
  await expect(page.getByText(t("T-5164"))).toBeVisible();
  await page.getByLabel(tList("T-2203")[1], { exact: true }).first().fill("900");
  await page.getByRole("button", { name: saveLines, exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: t("T-5164") })).toBeVisible();
  expect((await getBudgetSummary(id))?.totals.assigned).toBe(700);
});
