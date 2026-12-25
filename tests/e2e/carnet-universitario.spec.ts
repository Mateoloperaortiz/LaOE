import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { person } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { E2E_MEMBER_EMAIL, memberPerson } from "./identities";

// El carnet universitario (ADR-150, ADR-191): mientras falte, «Hoy» lo pide en «Te toca»; se
// completa en Ajustes con cuatro pares hexadecimales y el pendiente desaparece.

test.use({ storageState: "tests/e2e/.auth/member.json" });

test("«Hoy» pide el carnet, Ajustes lo guarda normalizado y el pendiente desaparece", async ({
  page,
}) => {
  const cleared = await getDb()
    .update(person)
    .set({ cardUid: null })
    .where(eq(person.email, E2E_MEMBER_EMAIL))
    .returning({ id: person.id });
  expect(cleared).toHaveLength(1);

  const [, yourTurn] = tList("T-4890");
  const carnet = tList("T-4891")[6];
  await page.goto("/app");
  const pending = page.getByRole("region", { name: yourTurn, exact: true });
  const link = pending.getByRole("link", { name: carnet, exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/app\/ajustes#cardUid$/);

  const contact = page.getByRole("group", { name: t("T-1630") });
  const save = contact.getByRole("button", { name: t("T-253"), exact: true });
  const field = contact.getByRole("textbox", { name: t("T-4100"), exact: true });
  await expect(field).toBeFocused();
  await field.fill("zz");
  await save.click();
  await expect(page.getByText(t("T-4102")).first()).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");

  await field.fill("0a 1b 2c 3d");
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST"),
    save.click(),
  ]);
  await expect(page.getByText(t("T-259")).first()).toBeVisible();
  await expect(field).toHaveValue("0A 1B 2C 3D");
  await expectNoViolations(page);

  const saved = await memberPerson();
  expect(saved?.cardUid).toBe("0A 1B 2C 3D");

  await page.goto("/app");
  await expect(
    page.getByRole("region", { name: yourTurn, exact: true }).getByRole("link", { name: carnet }),
  ).toHaveCount(0);
});
