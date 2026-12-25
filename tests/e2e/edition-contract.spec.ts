import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { event } from "@/modules/events/schema";
import { CONTRACT_FILE_SLOTS, listContracts } from "@/modules/finance";
import { appointment, person } from "@/modules/people/schema";
import { deleteObject } from "@/shared/adapters/storage";
import { t, tLabels, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedConsent,
  seedCredential,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedTerm,
} from "../factories";
import { test } from "./fixtures";
import { E2E_MEMBER_EMAIL } from "./global-setup";

test.use({ storageState: "tests/e2e/.auth/member.json", viewport: { width: 390, height: 844 } });

test("Finanzas de una edición presenta tres PDF y Presidencia registra su firma en Avales", async ({
  page,
  browser,
}) => {
  test.slow();
  const [owner] = await getDb()
    .select({ id: person.id })
    .from(person)
    .where(eq(person.email, E2E_MEMBER_EMAIL));
  if (!owner) throw new Error("Falta el miembro de prueba");
  const [known] = await getDb()
    .select({ id: event.id })
    .from(event)
    .where(eq(event.slug, "inventiva"));
  const editionId = await seedEdition(
    known?.id ?? (await seedEvent("inventiva", "INVENTIVA")),
    "finanzas-prueba",
    "Edición de contratos",
  );
  const term = await seedTerm();
  const seat = await seedMacroeventDirector(owner.id, term, editionId, "FINANZAS");
  const email = "presidencia-contratos@ensayo.example";
  const password = randomBytes(18).toString("base64url");
  const president = await seedMember(email);
  await seedCredential(president, password);
  await seedConsent(president);
  await seedAppointment(president, term, "PRESIDENT");
  const title = "Alquiler de sonido de la edición";
  const fields = tList("T-5171");
  const labels = tLabels("T-5172", CONTRACT_FILE_SLOTS);
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const cleanup: string[] = [];
  try {
    await page.goto(`/app/macroeventos/${editionId}/contratos`);
    await expect(page.getByRole("heading", { name: t("T-5970") })).toBeVisible();
    await page.getByLabel(fields[1], { exact: true }).fill(title);
    await page.getByLabel(fields[2], { exact: true }).fill("Proveedor ficticio");
    await page.getByLabel(fields[3], { exact: true }).fill("2000");
    for (const slot of CONTRACT_FILE_SLOTS) {
      await page.getByLabel(labels[slot], { exact: true }).setInputFiles({
        name: `${slot}.pdf`,
        mimeType: "application/pdf",
        buffer: Buffer.from(`%PDF-1.4\nRespaldo de ${slot}\n%%EOF`),
      });
    }
    await page.getByRole("button", { name: fields[4] }).click();
    await expect(page.getByText(tList("T-5175")[2], { exact: true })).toBeVisible();
    const [row] = await listContracts({ editionId, personId: owner.id });
    if (!row) throw new Error("Falta el expediente");
    for (const slot of CONTRACT_FILE_SLOTS)
      cleanup.push(`contracts/files/${row.id}/${slot}/${row.files[slot].digest}`);
    const board = await context.newPage();
    await board.goto("/ingresar?next=%2Fadmin%2Favales");
    await board.getByLabel(t("T-042")).fill(email);
    await board.getByLabel(t("T-2094"), { exact: true }).fill(password);
    await board.getByRole("button", { name: t("T-2095"), exact: true }).click();
    await board.getByRole("link", { name: title }).click();
    for (const slot of CONTRACT_FILE_SLOTS) {
      const link = board.getByRole("link", { name: `${labels[slot]} · ${slot}.pdf`, exact: true });
      const href = await link.getAttribute("href");
      if (!href) throw new Error("Falta la descarga");
      const response = await board.request.get(href);
      expect(await response.text()).toContain(`Respaldo de ${slot}`);
      expect((await page.request.get(href, { maxRedirects: 0 })).status()).toBe(302);
    }
    await board.getByRole("button", { name: fields[5], exact: true }).click();
    await expect(board).toHaveURL(/guardado=1/);
    await page.reload();
    await expect(page.locator("summary").filter({ hasText: title })).toContainText(
      tList("T-5173")[1],
    );
    await getDb().delete(appointment).where(eq(appointment.id, seat));
    expect(
      (await page.request.get(`/api/contratos/${row.id}/legal`, { maxRedirects: 0 })).status(),
    ).toBe(404);
  } finally {
    await context.close();
    await Promise.all(cleanup.map((key) => deleteObject(key)));
  }
});
