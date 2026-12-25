import { expect, type Page } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { prepareBoardScenarios } from "../review/board-scenarios";
import { expectNoViolations } from "./axe";
import { signIn } from "./board-sign-in";
import { test } from "./fixtures";

const destination = "/admin/cotizaciones";
const supplier = "Proveedor sintético del comité";
const changes = "Incluye en la propuesta el costo del transporte.";

async function review(page: Page, outcome: "CHANGES" | "REVIEWED", note: string) {
  const [open, field, observations, save] = tList("T-5678");
  const quote = page.locator("article").filter({ hasText: supplier });
  await quote.locator("summary").filter({ hasText: open }).click();
  await quote.getByLabel(field, { exact: true }).selectOption(outcome);
  await quote.getByLabel(observations, { exact: true }).fill(note);
  await quote.getByRole("button", { name: save }).click();
  await expect(page).toHaveURL(/guardado=review/);
  await expect(quote.getByText(note, { exact: true })).toBeVisible();
}

async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expectNoViolations(page);
}

test("el CAF asignado observa una cotización, el comité corrige y ambos revisan sin decidir el pago", async ({
  browser,
}) => {
  test.slow();
  const session = await prepareBoardScenarios();
  const treasurer = await signIn(
    browser,
    session,
    "treasurer",
    `/admin/comites/${session.slug}?area=finanzas`,
  );
  await treasurer.setViewportSize({ width: 390, height: 844 });
  await treasurer.getByRole("link", { name: t("T-5700") }).click();
  await treasurer.getByRole("link", { name: t("T-5669") }).click();
  const [, event, line] = tList("T-5668");
  const [name, subject, total, support] = tList("T-5670");
  const [submit, correct, edit, history] = tList("T-5677");
  await treasurer.getByLabel(event, { exact: true }).selectOption(session.approvedEventId);
  await treasurer.getByLabel(line, { exact: true }).selectOption({ label: "Escenario" });
  await treasurer.getByLabel(name, { exact: true }).fill(supplier);
  await treasurer.getByLabel(subject, { exact: true }).fill("Montaje de sonido");
  await treasurer.getByLabel(total, { exact: true }).fill("25000");
  await treasurer
    .getByLabel(support, { exact: true })
    .fill("https://synthetic.sharepoint.com/sites/CAF/uno.pdf");
  await fits(treasurer);
  await treasurer.getByRole("button", { name: submit }).click();
  await expect(treasurer).toHaveURL(/guardado=quote/);
  const caf = await signIn(browser, session, "caf", destination);
  await expect(caf.getByText(t("T-5695"))).toBeVisible();
  await expect(caf.getByText(supplier)).toHaveCount(0);
  const vp = await signIn(browser, session, "finance", `${destination}?vista=caf`);
  const companion = session.accounts.find((a) => a.key === "caf");
  if (!companion) throw new Error("Falta el acompañante del ensayo");
  const assignment = vp
    .locator("form")
    .filter({ has: vp.locator(`input[value="${session.committeeId}"]`) });
  await assignment.getByRole("combobox").selectOption(companion.id);
  await assignment.getByRole("button").click();
  await expect(vp).toHaveURL(/guardado=companion/);
  await caf.reload();
  await review(caf, "CHANGES", changes);
  await treasurer.reload();
  await expect(treasurer.getByText(changes)).toBeVisible();
  await treasurer.getByRole("link", { name: edit }).click();
  await treasurer.getByLabel(total, { exact: true }).fill("30000.50");
  const newFile = "https://teams.microsoft.com/l/file/cotizacion-corregida";
  await treasurer.getByLabel(support, { exact: true }).fill(newFile);
  await treasurer.getByRole("button", { name: correct }).click();
  await expect(treasurer).toHaveURL(/guardado=quote/);
  await caf.goto(destination);
  await review(caf, "REVIEWED", "El transporte está incluido.");
  await vp.goto(destination);
  await review(vp, "REVIEWED", "Revisé la propuesta y su vigencia.");
  await fits(vp);
  await treasurer.reload();
  await expect(treasurer.getByRole("article").getByText(tList("T-5663")[2])).toBeVisible();
  await expect(treasurer.getByRole("link", { name: t("T-5672") })).toHaveAttribute("href", newFile);
  await treasurer.locator("summary").filter({ hasText: history }).click();
  await expect(treasurer.getByText(changes)).toBeVisible();
  await fits(treasurer);
  await caf.getByRole("link", { name: t("T-5686") }).click();
  const [create, date, aspect, recommendation, observation, save] = tList("T-5689");
  await caf.getByRole("link", { name: create }).click();
  await expect(caf.getByLabel(name, { exact: true })).toHaveValue(supplier);
  await caf.getByLabel(subject).fill("Sonido");
  await caf.getByLabel(date).fill(session.day);
  await caf.getByLabel(aspect, { exact: true }).selectOption("DELIVERY");
  await caf.getByLabel(recommendation, { exact: true }).selectOption("RECOMMEND");
  const experience = "El montaje se terminó a tiempo.";
  await caf.getByLabel(observation, { exact: true }).fill(experience);
  await caf.getByRole("button", { name: save }).click();
  await expect(caf).toHaveURL(/guardado=supplier/);
  await treasurer.getByRole("link", { name: t("T-5686") }).click();
  await expect(treasurer.getByText(experience)).toBeVisible();
  await expect(treasurer.getByRole("link", { name: create })).toHaveCount(0);
  await fits(treasurer);
});
