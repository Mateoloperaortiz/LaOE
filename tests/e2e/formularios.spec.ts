import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { seedForm, seedSubmission } from "../factories";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { addFormField } from "./form-fields";
import { openAs } from "./sessions";

// Formularios propios (ADR-013, ADR-037).

const SLUG = "e2e-postulacion";
const EMAIL = "e2e-formulario@gmail.com";

test("crear formulario público, responderlo y revisar la respuesta", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("ADMIN crea un formulario con campos y lo abre", async () => {
    const page = await openAs(browser, "admin");

    await page.goto("/admin/formularios?nuevo=1");
    const panel = page.getByRole("dialog");
    await panel.getByLabel(tList("T-910")[0]).fill(SLUG);
    await panel.getByLabel(tList("T-910")[1]).fill("e2e Postulación");
    await panel.getByLabel(tList("T-910")[2]).fill("Contanos de vos.");
    await panel.getByLabel(tList("T-910")[4]).selectOption("OPEN");
    await panel.getByRole("button", { name: t("T-253") }).click();
    await expect(page.getByText(t("T-259"))).toBeVisible();
    await expectNoViolations(page);

    await page.getByRole("link", { name: "e2e Postulación" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("e2e Postulación");
    await expect(page.getByText(copyPattern("T-921"))).toBeVisible();
    await addFormField(page, {
      key: "motivo",
      label: "¿Por qué querés entrar?",
      type: "TEXTAREA",
      required: true,
    });
    await addFormField(page, {
      key: "comite",
      label: "Comité que te interesa",
      type: "SELECT",
      options: "A3\nPIXEL",
    });
    await expect(page.getByRole("cell", { name: "Comité que te interesa" })).toBeVisible();
    // Las acciones: crear la persona como prospecto.
    await page.getByLabel(tList("T-930")[0]).check();
    await page
      .getByRole("button", { name: t("T-253") })
      .last()
      .click();
    await expect(page.getByText(tList("T-933")[1])).toBeVisible();
    await expectNoViolations(page);
  });
  await test.step("responde con consentimiento, no puede repetir el correo y el honeypot no guarda", async () => {
    const page = await openAs(browser, "visitor");

    await page.goto(`/f/${SLUG}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("e2e Postulación");
    await expectNoViolations(page);
    // Sin conexión (ADR-118): el envío falla y el formulario sigue ahí con lo escrito y con lo
    // elegido en su lista, que se elige una sola vez, antes del corte.
    await page.getByLabel(tList("T-851")[0]).fill("Lu");
    await page.getByLabel("¿Por qué querés entrar?").fill("Se cayó la red.");
    await page.getByLabel("Comité que te interesa").selectOption("A3");
    await page.context().setOffline(true);
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByRole("alert").filter({ hasText: t("T-3252") })).toBeVisible();
    await expect(page.getByLabel(tList("T-851")[0])).toHaveValue("Lu");
    await expect(page.getByLabel("¿Por qué querés entrar?")).toHaveValue("Se cayó la red.");
    await expect(page.getByLabel("Comité que te interesa")).toHaveValue("A3");
    await page.context().setOffline(false);
    await page.getByLabel("¿Por qué querés entrar?").fill("");
    // Sin consentimiento ni motivo: errores por campo.
    await page.getByLabel(tList("T-851")[0]).fill("Lu");
    await page.getByLabel(tList("T-851")[1]).fill("Prueba");
    await page.getByLabel(tList("T-851")[2]).fill(EMAIL);
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-853")).first()).toBeVisible();
    // La acción respondió un error: la lista sigue en lo elegido y el reintento la manda así (la
    // bandeja del ADMIN muestra «A3» más abajo).
    await expect(page.getByLabel("Comité que te interesa")).toHaveValue("A3");
    await page.getByLabel("¿Por qué querés entrar?").fill("Quiero aportar en logística.");
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-858"))).toBeVisible();
    await expect(page.getByLabel("Comité que te interesa")).toHaveValue("A3");
    await page.getByLabel(copyPattern("T-154")).check();
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-859"))).toBeVisible();
    await expectNoViolations(page);

    await page.goto(`/f/${SLUG}`);
    await page.getByLabel(tList("T-851")[0]).fill("Lu");
    await page.getByLabel(tList("T-851")[1]).fill("Prueba");
    await page.getByLabel(tList("T-851")[2]).fill(EMAIL);
    await page.getByLabel("¿Por qué querés entrar?").fill("Otra vez.");
    await page.getByLabel(copyPattern("T-154")).check();
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-862"))).toBeVisible();

    // El campo trampa lleno responde "gracias" sin guardar.
    await page.goto(`/f/${SLUG}`);
    await page.getByLabel(tList("T-851")[0]).fill("Bot");
    await page.getByLabel(tList("T-851")[1]).fill("Spam");
    await page.getByLabel(tList("T-851")[2]).fill("e2e-bot@spam.test");
    await page.getByLabel("¿Por qué querés entrar?").fill("spam");
    await page.getByLabel(copyPattern("T-154")).check();
    await page.locator('input[name="sitio_web"]').fill("http://spam", { force: true });
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-859"))).toBeVisible();
  });
  await test.step("ADMIN ve la respuesta en la bandeja y en la pestaña Formularios de la persona", async () => {
    const page = await openAs(browser, "admin");

    await page.goto("/admin/formularios");
    await page.getByRole("link", { name: "e2e Postulación" }).click();
    await page.getByRole("link", { name: new RegExp(`${tList("T-910")[11]} \\(1\\)`) }).click();
    await page.waitForURL(/\/admin\/formularios\/[^/]+\/respuestas$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      new RegExp(`${tList("T-935")[1]} · e2e Postulación`),
    );
    await expect(page.getByRole("cell", { name: EMAIL })).toBeVisible();
    await expect(page.getByRole("cell", { name: "e2e-bot@spam.test" })).toHaveCount(0);
    await page.getByRole("link", { name: "Lu Prueba" }).first().click();
    const panel = page.getByRole("dialog");
    await expect(panel.getByText("Quiero aportar en logística.")).toBeVisible();
    await expect(panel.getByText("A3", { exact: true })).toBeVisible();
    await expectNoViolations(page);

    await page.goto("/admin/personas?q=e2e-formulario");
    await page.getByRole("link", { name: "Lu Prueba" }).first().click();
    await page.waitForURL(/\/admin\/personas\/[^/?]+$/);
    const header = page.locator("header").filter({
      has: page.getByRole("heading", { name: "Lu Prueba", level: 1 }),
    });
    await expect(header.getByText(tList("T-429")[0], { exact: true })).toBeVisible();
    await page
      .getByRole("link", { name: tList("T-432")[5], exact: true })
      .last()
      .click();
    await expect(
      page.getByRole("link", { name: t("T-946", { formulario: "e2e Postulación" }) }),
    ).toBeVisible();
    await expectNoViolations(page);
  });
});

test("inscribirse a una edición mediante un formulario de miembros", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("el formulario de miembros exige sesión e inscribe a la edición", async () => {
    const page = await openAs(browser, "admin");

    await page.goto("/admin/formularios?nuevo=1");
    const panel = page.getByRole("dialog");
    await panel.getByLabel(tList("T-910")[0]).fill("e2e-inscripcion");
    await panel.getByLabel(tList("T-910")[1]).fill("e2e Inscripción");
    await panel.getByLabel(tList("T-910")[3]).selectOption("MEMBERS");
    await panel.getByLabel(tList("T-910")[4]).selectOption("OPEN");
    await panel.getByRole("button", { name: t("T-253") }).click();
    await expect(page.getByText(t("T-259"))).toBeVisible();
    await page.getByRole("link", { name: "e2e Inscripción" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("e2e Inscripción");
    const edition = page.getByLabel(tList("T-930")[2]);
    await expect(edition.locator("option").nth(1)).toBeAttached();
    const options = await edition.locator("option").allTextContents();
    const first = options.find((label) => label !== tList("T-932")[1]);
    if (!first) throw new Error("sin ediciones en el seed");
    await edition.selectOption({ label: first });
    await page
      .getByRole("button", { name: t("T-253") })
      .last()
      .click();
    await expect(page.getByText(tList("T-933")[1])).toBeVisible();

    // ADMIN también es miembro, así que puede responder.
    await page.goto("/f/e2e-inscripcion");
    await expect(page.getByText(copyPattern("T-872"))).toBeVisible();
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-859"))).toBeVisible();
    await expect(page.getByText(copyPattern("T-867"))).toBeVisible();
    await page.goto("/f/e2e-inscripcion");
    await page.getByRole("button", { name: t("T-852") }).click();
    await expect(page.getByText(t("T-862"))).toBeVisible();
  });
});

test("las respuestas no le llegan al navegador de quien no es ADMIN", async ({ browser }) => {
  const formId = await seedForm("e2e-respuestas-reservadas");
  const email = "e2e-respuesta-reservada@example.invalid";
  const submissionId = await seedSubmission(formId, email);
  const path = `/admin/formularios/${formId}/respuestas?ver=${submissionId}`;
  // La página y los datos que pide el router al navegar: la redirección sola no basta.
  for (const headers of [{}, { RSC: "1" }]) {
    const admin = await openAs(browser, "admin");
    expect(await (await admin.request.get(path, { headers })).text()).toContain(email);
    const member = await openAs(browser, "member");
    expect(await (await member.request.get(path, { headers })).text()).not.toContain(email);
  }
});
