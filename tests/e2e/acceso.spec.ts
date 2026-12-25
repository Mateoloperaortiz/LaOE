import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { t } from "@/shared/copy";
import {
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedMembership,
  seedPerson,
} from "../factories";
import { seedMemberWithConsent } from "../factories/consented-member";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm } from "./identities";
import { openAs } from "./sessions";
import { passStepUpIfNeeded } from "./stepup";

// Acceso sin correo (ADR-051): la junta emite el enlace, la persona elige su contraseña, entra y
// después la cambia desde Ajustes. Todo con una persona desechable.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const stamp = randomBytes(4).toString("hex");
const prefix = `e2e-acceso-${stamp}`;
const PASSWORD = "caracol de tinta 91";
const NEW_PASSWORD = "bulevar sin nombre 77";
let personId: string;
let committeeId: string;

test.beforeEach(async () => {
  const current = await currentTerm();
  committeeId = await seedCommittee(prefix, `${prefix} comité`, { publicationStatus: "DRAFT" });
  // ADR-048: sin autorización viva no se llega a Mi OE, y esta suite prueba el acceso.
  personId = await seedMemberWithConsent(`${prefix}@eafit.edu.co`, {
    firstName: "Acceso",
    lastName: "Sintético",
    source: "E2E",
  });
  await seedCommitteeMembership(personId, committeeId, current.id, "MIEMBRO", { joinedAt: null });

  // Dos pertenencias del término que la lista del comité no muestra: quien se cambió de comité y
  // quien salió de la OE con la pertenencia abierta. Tampoco pueden contar en su chip.
  const movedId = await seedMember(`${prefix}-cambio@eafit.edu.co`, {
    firstName: "Cambio",
    lastName: "Sintético",
    source: "E2E",
  });
  const departedId = await seedPerson(`${prefix}-baja@eafit.edu.co`, {
    firstName: "Baja",
    lastName: "Sintética",
    stage: "ALUMNI",
    source: "E2E",
  });
  await seedMembership(departedId, current.id, "INACTIVE", { endReason: "RESIGNATION" });
  await seedCommitteeMembership(movedId, committeeId, current.id, "MIEMBRO", {
    joinedAt: null,
    leftAt: new Date(),
  });
  await seedCommitteeMembership(departedId, committeeId, current.id, "MIEMBRO", { joinedAt: null });
});

test("la junta emite el enlace, la persona elige su contraseña y después la cambia", async ({
  page,
  browser,
}) => {
  await page.goto(`/admin/personas/activacion?comite=${prefix}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-2128"));
  const listed = page.getByRole("listitem").filter({ hasText: "Acceso Sintético" });
  await expect(listed.getByText(t("T-2137"))).toBeVisible();
  // El chip cuenta a las mismas personas que la lista, no las pertenencias cerradas ni las bajas.
  await expect(page.getByRole("listitem").filter({ hasText: "Sintétic" })).toHaveCount(1);
  await expect(page.locator(`#avance-${committeeId}`)).toHaveText("0/1");
  await listed.getByRole("link").click();
  await expectNoViolations(page);

  await page.getByRole("button", { name: t("T-2119") }).click();
  await passStepUpIfNeeded(page);
  if (!page.url().includes("/activacion")) {
    await page.goto(`/admin/personas/activacion?comite=${prefix}&persona=${personId}`);
    await page.getByRole("button", { name: t("T-2119") }).click();
  }
  await expect(page.getByText(copyPattern("T-2122"))).toBeVisible();
  const link = (await page.locator("code").first().textContent())?.trim() ?? "";
  expect(link).toContain("/activar/");

  // Contexto nuevo: quien recibe el enlace no tiene sesión.
  const personPage = await openAs(browser, "visitor");
  await personPage.goto(link);
  await expect(personPage.getByRole("heading", { level: 1 })).toHaveText(t("T-2101"));
  await expect(personPage.getByText(t("T-2102", { nombre: "Acceso" }))).toBeVisible();
  await expectNoViolations(personPage);

  // Las reglas de contraseña se aplican antes de consumir el enlace.
  await personPage.getByLabel(t("T-2103")).fill("corta");
  await personPage.getByLabel(t("T-2104")).fill("corta");
  await personPage.getByRole("button", { name: t("T-2106") }).click();
  await expect(personPage.locator("#activar-error")).toContainText(t("T-2108"));

  await personPage.getByLabel(t("T-2103")).fill(PASSWORD);
  await personPage.getByLabel(t("T-2104")).fill(PASSWORD);
  await personPage.getByRole("button", { name: t("T-2106") }).click();
  await expect(personPage).toHaveURL(/\/app$/);
  await expect(personPage.getByRole("heading", { level: 1 })).toContainText(
    t("T-060", { "nombre preferido": "Acceso" }),
  );

  // El enlace ya no sirve.
  const other = await personPage.context().newPage();
  await other.goto(link);
  await expect(other.getByText(t("T-2107"))).toBeVisible();
  await other.close();

  // Y la contraseña se cambia desde Ajustes, que cierra las demás sesiones.
  await personPage.goto("/app/ajustes#sesiones");
  await personPage.getByLabel(t("T-2114")).fill(PASSWORD);
  await personPage.getByLabel(t("T-2103")).fill(NEW_PASSWORD);
  await personPage.getByLabel(t("T-2104")).fill(NEW_PASSWORD);
  await personPage.getByRole("button", { name: t("T-253"), exact: true }).click();
  await expect(personPage.getByText(t("T-2116"))).toBeVisible();

  await personPage.context().close();

  // De vuelta en la jornada, la persona ya no lleva la insignia y su comité queda completo.
  await page.goto(`/admin/personas/activacion?comite=${prefix}`);
  await expect(page.locator(`#avance-${committeeId}`)).toHaveText("1/1");
  await expect(listed.getByText(t("T-2137"))).toHaveCount(0);
});
