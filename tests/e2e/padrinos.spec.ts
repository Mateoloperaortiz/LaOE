import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { seedConsent, seedMembership, seedPerson } from "../factories";
import { sinViolaciones } from "./axe";
import { test } from "./fixtures";
import { currentTerm } from "./identities";
import { activateAs } from "./sessions";

// Padrinos (ADR-185): ADMIN le asigna a un nuevo del semestre un egresado con acceso (ADR-184), y el
// egresado ve a su ahijado en Mi OE.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const marca = randomBytes(4).toString("hex");
const [, , ahijado, padrino] = tList("T-5017");
const [titulo, , , tusAhijados, egresado] = tList("T-5016");
let egresadoId: string;

test.beforeEach(async () => {
  const current = await currentTerm();
  const nueva = await seedPerson(`e2e-ahijada-${marca}@eafit.edu.co`, {
    firstName: "Ahijada",
    lastName: `Sintética ${marca}`,
    source: "E2E",
  });
  await seedMembership(nueva, current.id);
  egresadoId = await seedPerson(`e2e-padrino-${marca}@eafit.edu.co`, {
    firstName: "Padrino",
    lastName: `Egresado ${marca}`,
    stage: "ALUMNI",
    source: "E2E",
  });
  await seedMembership(egresadoId, current.id, "INACTIVE", { endReason: "GRADUATION" });
  await seedConsent(egresadoId);
});

test("ADMIN asigna un egresado como padrino y el egresado ve a su ahijada", async ({
  page,
  browser,
}) => {
  await page.goto("/admin/personas/padrinos?nuevo=1");
  const panel = page.getByRole("dialog");
  await panel
    .getByLabel(ahijado, { exact: true })
    .selectOption({ label: `Ahijada Sintética ${marca}` });
  await panel
    .getByLabel(padrino, { exact: true })
    .selectOption({ label: `Padrino Egresado ${marca} · ${egresado}` });
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await expect(page.getByRole("cell", { name: `Ahijada Sintética ${marca}` })).toBeVisible();

  const suya = await activateAs(browser, egresadoId);
  await expect(suya).toHaveURL(/\/app\/egresados$/);

  await suya.goto("/app/padrinos");
  await expect(suya.getByRole("heading", { level: 1 })).toHaveText(titulo);
  const lista = suya.getByRole("region", { name: tusAhijados });
  await expect(lista.getByText(`Ahijada Sintética ${marca}`)).toBeVisible();
  await sinViolaciones(suya);
});
