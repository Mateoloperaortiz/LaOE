import { expect } from "@playwright/test";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { consent } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import { seedConfig, seedPage } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { memberPerson } from "./identities";

// Autorización en el primer ingreso (ADR-048): sin ella Mi OE no se abre, y la persona la da
// leyendo la política publicada.
test.use({ storageState: "tests/e2e/.auth/member.json" });

const BODY = "Texto sintético de la política para la suite e2e.";
let memberId: string;

async function seedPolicy(status: "PUBLISHED" | "DRAFT"): Promise<void> {
  await seedPage("privacidad", "Tratamiento de datos personales", {
    body: BODY,
    status,
    audience: "PUBLIC",
  });
}

test.beforeEach(async () => {
  memberId = (await memberPerson()).id;
  await seedConfig("privacy.policyVersion", '"prueba-v1"');
  await getDb()
    .delete(consent)
    .where(and(eq(consent.personId, memberId), eq(consent.purpose, "MEMBERSHIP")));
});

test("sin autorización, Mi OE lleva a la pantalla y aceptar la registra como propia", async ({
  page,
}) => {
  await seedPolicy("PUBLISHED");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/autorizacion$/);
  await expect(page.getByRole("heading", { level: 1, name: t("T-2085") })).toBeVisible();
  await expect(page.getByText(BODY)).toBeVisible();
  await expectNoViolations(page);

  await page.getByRole("button", { name: t("T-2087") }).click();
  await expect(page).toHaveURL(/\/app$/);

  const live = await getDb()
    .select({ source: consent.source, policyVersion: consent.policyVersion })
    .from(consent)
    .where(
      and(
        eq(consent.personId, memberId),
        eq(consent.purpose, "MEMBERSHIP"),
        isNull(consent.revokedAt),
      ),
    );
  expect(live).toEqual([{ source: "SELF", policyVersion: "prueba-v1" }]);
});

test("con la política sin publicar avisa y no ofrece aceptar", async ({ page }) => {
  await seedPolicy("DRAFT");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/autorizacion$/);
  await expect(page.getByText(t("T-2088"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("T-2087") })).toHaveCount(0);
});
