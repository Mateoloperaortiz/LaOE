import { expect } from "@playwright/test";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { decideBudgetApprovalAs, requestBudgetDraftApprovalAs } from "@/modules/finance";
import { getBudgetSummary } from "@/modules/finance/domain/budget-reads";
import {
  approveBudgetAs,
  createBudgetAs,
  openBudgetAs,
  setBudgetLinesAs,
} from "@/modules/finance/domain/budgets";
import { committee } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { seedAppointment, seedTerm } from "../factories";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { E2E_CALENDAR } from "./calendar";
import { test } from "./fixtures";
import { memberPerson } from "./identities";
import { openAs } from "./sessions";

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("cada compra pasa por la VP Financiera y el comité registra el pago una sola vez", async ({
  page,
  browser,
}) => {
  const [home] = await getDb()
    .select()
    .from(committee)
    .where(eq(committee.status, "ACTIVE"))
    .orderBy(asc(committee.name))
    .limit(1);
  if (!home) throw new Error("Falta comité sintético");
  const vp = await memberPerson();
  await seedAppointment(vp.id, await seedTerm(), "VP_FINANCE");
  const { id } = await createBudgetAs(SYSTEM_ACTOR, {
    committeeId: home.id,
    year: Number(E2E_CALENDAR.day.slice(0, 4)),
    submittedOn: E2E_CALENDAR.day,
  });
  await setBudgetLinesAs(SYSTEM_ACTOR, id, {
    lines: [
      { name: "Logística", assigned: 1000 },
      { name: "Alimentación", assigned: 500 },
    ],
  });
  // ADMIN anota Desarrollo Estudiantil y la VP Financiera decide su aval (ADR-208).
  await approveBudgetAs(SYSTEM_ACTOR, id, {
    approver: "STUDENT_DEVELOPMENT",
    on: E2E_CALENDAR.day,
  });
  const ordinary = await requestBudgetDraftApprovalAs(SYSTEM_ACTOR, id, { committeeId: home.id });
  await decideBudgetApprovalAs({ personId: vp.id, ip: null }, ordinary.id, {
    decision: "APPROVED",
  });
  await openBudgetAs(SYSTEM_ACTOR, id);
  await page.goto(`/admin/comites/${home.slug}?area=finanzas`);
  const expense = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: t("T-2192"), exact: true }) });
  await expense.getByLabel(tList("T-2194")[2], { exact: true }).fill("100");
  await expense.getByLabel(tList("T-2194")[3], { exact: true }).fill("Gasto operativo sintético");
  await expense.getByRole("button", { name: t("T-2192"), exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: copyPattern("T-2292") })).toBeVisible();
  await page.getByRole("button", { name: tList("T-2298")[3], exact: true }).click();
  await expect(page.getByRole("status")).toContainText(tList("T-2298")[4]);
  await expense.getByLabel(tList("T-2194")[2], { exact: true }).fill("100");
  await expense.getByLabel(tList("T-2194")[3], { exact: true }).fill("Gasto operativo sintético");
  await expense.getByRole("button", { name: t("T-2192"), exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-2198"));
  const [register, , waiting, paid] = tList("T-5165");
  const history = page.getByRole("region", { name: tList("T-5159")[0], exact: true });
  await expect(history).toContainText("Pendiente");
  await expect(page.getByRole("button", { name: register, exact: true })).toHaveCount(0);
  expect((await getBudgetSummary(id))?.totals.spent).toBe(0);
  const desk = await openAs(browser, "member");
  await desk.goto(new URL("/admin/mesa", page.url()).href);
  await desk.getByRole("link").filter({ hasText: "Gasto operativo sintético" }).click();
  await expect(desk.getByText("Logística", { exact: true })).toBeVisible();
  await desk.getByRole("button", { name: tList("T-5086")[0], exact: true }).click();
  await expect(desk).toHaveURL(/guardado=1/);
  await page.reload();
  await expect(history).toContainText(waiting);
  expect((await getBudgetSummary(id))?.totals.spent).toBe(0);
  await history.getByRole("button", { name: register, exact: true }).click();
  await expect(page.getByRole("status")).toContainText(t("T-5166"));
  await expect(history).toContainText(paid);
  await expect(history.getByRole("button", { name: register, exact: true })).toHaveCount(0);
  await expect(page.getByLabel(t("T-2334"), { exact: true })).toHaveAttribute("required", "");
  await expectNoViolations(page);
  const summary = await getBudgetSummary(id);
  expect(summary?.expenses).toHaveLength(1);
  expect(summary?.totals).toEqual({ assigned: 1500, spent: 100, committed: 0, available: 1400 });
  expect(summary?.transfers).toHaveLength(0);
});
