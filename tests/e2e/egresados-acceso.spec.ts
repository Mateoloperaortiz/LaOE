import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { seedConsent, seedMembership, seedOccasion, seedPerson } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm } from "./identities";
import { activateAs } from "./sessions";

// Egresados con acceso (ADR-184): quien egresó entra con el enlace de la junta a su red, con su propia
// barra, y lo demás de Mi OE y la operación lo devuelven a la red.

const stamp = randomBytes(4).toString("hex");
let personId: string;
let currentTermId: string;

test.beforeEach(async () => {
  const current = await currentTerm();
  currentTermId = current.id;
  personId = await seedPerson(`e2e-egresada-${stamp}@eafit.edu.co`, {
    firstName: "Egresada",
    lastName: "Sintética",
    stage: "ALUMNI",
    source: "E2E",
  });
  await seedMembership(personId, current.id, "INACTIVE", { endReason: "GRADUATION" });
  await seedConsent(personId);
});

test("quien egresó entra con su enlace a la red y no a lo de quien participa", async ({
  browser,
}) => {
  const page = await activateAs(browser, personId);

  await expect(page).toHaveURL(/\/app\/egresados$/);
  await expect(page.getByText(t("T-5009"))).toBeVisible();
  const barra = page.getByRole("navigation", { name: t("T-1663") });
  for (const label of tList("T-5008")) {
    await expect(barra.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expectNoViolations(page);

  for (const route of ["/app/agenda", "/app/asistencia", "/app/yo", "/admin"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/app\/egresados$/);
  }
  await page.goto("/app/ajustes");
  await expect(page).toHaveURL(/\/app\/ajustes$/);
});

test("un egresado no alcanza las rutas de API exclusivas de miembros", async ({ browser }) => {
  const assembly = await seedOccasion(currentTermId, {
    title: `e2e-egresada-asamblea-${stamp}`,
    kind: "ASSEMBLY",
    assemblyKind: "ORDINARY",
    points: 0,
  });
  const page = await activateAs(browser, personId);
  await expect(page).toHaveURL(/\/app\/egresados$/);

  for (const apiPath of [
    `/api/asambleas/${assembly.id}/vivo`,
    `/api/asambleas/${assembly.id}/vivo?vista=proyector`,
    "/api/documentos/documentosintetico1/pdf",
    "/api/wallet/apple",
    "/api/retos/evidencia/evidenciasintetica1",
    "/api/fotos/fotoprueba12345?w=480",
  ]) {
    const response = await page.request.get(apiPath, { maxRedirects: 0 });
    expect(response.status(), apiPath).toBe(403);
  }

  // Lo que ADR-184 sí permite sigue abierto para el egresado.
  for (const allowed of [
    "/app/egresados",
    "/app/oportunidades",
    "/app/padrinos",
    "/app/yo/trayectoria",
    "/app/avisos",
    "/app/ajustes",
  ]) {
    await page.goto(allowed);
    await expect(page).toHaveURL(new RegExp(`${allowed}$`));
  }
});
