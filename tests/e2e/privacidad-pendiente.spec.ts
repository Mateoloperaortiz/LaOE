import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { formSubmission } from "@/modules/forms/schema";
import { person } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { seedConfig, seedConsent, seedForm } from "../factories";
import { test } from "./fixtures";
import { memberPerson } from "./identities";

test.use({ storageState: "tests/e2e/.auth/member.json" });

let formId: string;
const slug = "e2e-politica-pendiente";

test.beforeEach(async () => {
  formId = await seedForm(slug, {
    title: "Política de prueba E2E",
    audience: "PUBLIC",
    status: "OPEN",
    consentRequired: true,
    fields: [],
    actions: { createPerson: true },
  });
});

test("la política pendiente mantiene Mi OE y deshabilita nuevas autorizaciones y formularios", async ({
  page,
}) => {
  await seedConsent((await memberPerson()).id, "COMMUNICATIONS");
  await seedConfig("privacy.policyVersion", "pendiente");
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    t("T-060", { "nombre preferido": "Miembro" }),
  );
  await page.goto("/app/ajustes#consentimientos");
  const consents = page.locator("#consentimientos");
  await expect(consents.getByText(t("T-1178"), { exact: false })).toBeVisible();
  const grants = consents.getByRole("button", { name: tList("T-413")[0], exact: true });
  expect(await grants.count()).toBeGreaterThan(0);
  for (const button of await grants.all()) await expect(button).toBeDisabled();
  const withdrawals = consents.getByRole("button", { name: tList("T-413")[1], exact: true });
  await expect(withdrawals).toHaveCount(1);
  await expect(withdrawals).toBeEnabled();
  await page.goto(`/f/${slug}`);
  await expect(page.getByText(t("T-1178"), { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: t("T-852"), exact: true })).toHaveCount(0);
  await seedConfig("privacy.policyVersion", "prueba-v2");
  await page.reload();
  await expect(page.getByRole("button", { name: t("T-852"), exact: true })).toBeVisible();
});

test("una página abierta antes de bloquear la política no puede guardar una aceptación", async ({
  page,
}) => {
  await seedConfig("privacy.policyVersion", "prueba-v1");
  await page.goto(`/f/${slug}`);
  const email = "e2e-politica-bloqueada@example.com";
  await page.getByRole("textbox", { name: tList("T-851")[0], exact: true }).fill("Persona");
  await page.getByRole("textbox", { name: tList("T-851")[1], exact: true }).fill("Sintética");
  await page.getByRole("textbox", { name: tList("T-851")[2], exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await seedConfig("privacy.policyVersion", "pendiente");
  await page.getByRole("button", { name: t("T-852"), exact: true }).click();
  await expect(page.getByText(t("T-1178"), { exact: false })).toBeVisible();
  expect(
    await getDb().select().from(formSubmission).where(eq(formSubmission.formId, formId)),
  ).toHaveLength(0);
  expect(await getDb().select().from(person).where(eq(person.email, email))).toHaveLength(0);
});
