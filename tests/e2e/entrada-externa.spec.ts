import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "@playwright/test";
import QRCode from "qrcode";
import { t, tList } from "@/shared/copy";
import { seedEdition, seedEvent, seedForm } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { openAs } from "./sessions";

// La entrada externa (ADR-187): alguien de afuera se inscribe a una edición por el formulario propio,
// recibe su entrada con el QR, y la puerta la lee desde una foto con la sesión de ADMIN.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const stamp = Math.random().toString(36).slice(2, 8);
const slug = `e2e-entrada-${stamp}`;
const visitorEmail = `e2e-visitante-${stamp}@example.com`;
const [viewEntry] = tList("T-5032");
const [entryTitle] = tList("T-5024");
let eventId: string;
let editionId: string;

test.beforeEach(async () => {
  eventId = await seedEvent(`e2e-evento-${stamp}`, `e2e-Evento ${stamp}`, {
    publicationStatus: "PUBLISHED",
  });
  editionId = await seedEdition(eventId, "2026-2", "2026-2", {
    startsAt: new Date(Date.now() + 10 * 86_400_000),
    publicationStatus: "PUBLISHED",
  });
  await seedForm(slug, {
    fields: [],
    consentRequired: false,
    actions: { createPerson: true, editionId },
  });
});

test("alguien de afuera se inscribe, recibe su entrada y la puerta la lee una vez", async ({
  page,
  browser,
}) => {
  const visitor = await openAs(browser, "visitor");
  const [name, lastName, email] = tList("T-851");
  await visitor.goto(`/f/${slug}`);
  await visitor.getByLabel(name).fill("Visitante");
  await visitor.getByLabel(lastName).fill(`Externa ${stamp}`);
  await visitor.getByLabel(email).fill(visitorEmail);
  await visitor.getByRole("button", { name: t("T-852") }).click();
  await expect(visitor.getByText(t("T-859"))).toBeVisible();
  await visitor.getByRole("link", { name: viewEntry }).click();
  await expect(visitor).toHaveURL(/\/entrada\/[A-Za-z0-9_-]{24}$/);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(entryTitle);
  await expect(visitor.getByRole("img", { name: t("T-5031") })).toBeVisible();
  await expectNoViolations(visitor);
  const link = visitor.url();

  // La puerta lee el QR desde una foto, como cuando la cámara no abre.
  const photo = join(mkdtempSync(join(tmpdir(), "entrada-")), "entrada.png");
  await QRCode.toFile(photo, link, { width: 480, margin: 2 });
  await page.goto(`/admin/eventos/${eventId}/ediciones/${editionId}/entrada`);
  await expect(page.getByText(t("T-5029", { adentro: 0, total: 1 }))).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(photo);
  await expect(page.getByText(t("T-5028", { nombre: `Visitante Externa ${stamp}` }))).toBeVisible();
  await page.reload();
  await expect(page.getByText(t("T-5029", { adentro: 1, total: 1 }))).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(photo);
  await expect(page.getByText(new RegExp(`Visitante Externa ${stamp} ya entró`))).toBeVisible();
});
