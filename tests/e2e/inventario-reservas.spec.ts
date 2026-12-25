import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { createItemAs, setReservationGrantAs } from "@/modules/inventory";
import { inventoryReservation } from "@/modules/inventory/schema";
import { listLogisticsSources } from "@/modules/people";
import { person } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { seedAppointment, seedCommittee, seedCommitteeMembership, seedMember } from "../factories";
import { reserveFromApprovedList } from "../factories/inventory-loan";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { adminPerson, currentTerm, memberPerson } from "./identities";
import { openAs } from "./sessions";

// Reservar desde Mi OE (ADR-191) y verlo en la Operación: el miembro de pruebas es dirección
// logística de un comité sintético con el permiso de la VP; reserva con el carrito, «Hoy» le
// recuerda recoger y, como VP por un momento, ve la reserva en la línea de tiempo y en el
// Calendario.

test.use({ storageState: "tests/e2e/.auth/member.json" });

const stamp = randomBytes(3).toString("hex");

async function prepare() {
  const member = await memberPerson();
  const current = await currentTerm();
  await getDb().update(person).set({ cardUid: "AB CD EF 12" }).where(eq(person.id, member.id));
  const vp = await seedMember(`e2e-vp-reservas-${stamp}@eafit.edu.co`, {
    firstName: "Vicepresidencia",
    lastName: `Sintética ${stamp}`,
    source: "E2E",
  });
  await seedAppointment(vp, current.id, "VP_ADMIN");
  const committee = await seedCommittee(`e2e-reservas-${stamp}`, `Comité de reservas ${stamp}`);
  await seedCommitteeMembership(member.id, committee, current.id, "LOGISTICA");
  const source = (await listLogisticsSources(member.id)).find(
    (entry) => entry.committeeId === committee,
  );
  if (!source) throw new Error("Falta el cargo logístico sintético");
  await setReservationGrantAs(
    { personId: vp, ip: null },
    { sourceKind: source.kind, sourceId: source.id, enabled: true },
  );
  const material = `Micrófono sintético ${stamp}`;
  const item = await createItemAs(
    { personId: vp, ip: null },
    { name: material, mode: "QUANTITY", total: 3, location: "Bodega sintética", box: "Caja R" },
  );
  return { member, current, source, material, itemId: item.id };
}

test("la dirección logística reserva con el carrito y «Hoy» le recuerda recoger", async ({
  page,
  browser,
}) => {
  const prepared = await prepare();
  await page.goto("/app/inventario");
  await expect(page.getByRole("heading", { level: 1, name: t("T-4300") })).toBeVisible();
  const add = page.getByRole("button", {
    name: t("T-5068", { material: prepared.material }),
  });
  await add.click();
  await add.click();
  const [, several] = tList("T-5069");
  await expect(page.getByText(several.replace("{n}", "2"))).toBeVisible();
  await expectNoViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const labels = tList("T-5189");
  await page.getByLabel(labels[6]).selectOption("OTHER");
  await page.getByLabel(labels[13]).fill("Acta logística de la jornada de prueba");
  await page.getByLabel(t("T-335"), { exact: true }).fill("Préstamo sintético del comité");
  await page.getByLabel(labels[12]).fill("Acta de planeación del comité");
  await page.getByRole("button", { name: labels[1], exact: true }).click();
  await expect(page.getByText(labels[17], { exact: true })).toBeVisible();
  const admin = await adminPerson();
  await seedAppointment(admin.id, prepared.current.id, "VP_ADMIN");
  const vpPage = await openAs(browser, "admin");
  await vpPage.goto("/admin/inventario/prestamos");
  await vpPage
    .getByRole("article")
    .filter({ hasText: "Préstamo sintético del comité" })
    .getByRole("button", { name: tList("T-5086")[0], exact: true })
    .click();
  await expect(vpPage).toHaveURL(/guardado=1/);
  await page.reload();
  await page.getByRole("button", { name: labels[16], exact: true }).click();
  await expect(page.getByText(t("T-4302"), { exact: true })).toBeVisible();
  const myReservations = page.getByRole("region", { name: t("T-4405") });
  await expect(myReservations.getByText(`2 × ${prepared.material}`)).toBeVisible();
  const [reservation] = await getDb()
    .select()
    .from(inventoryReservation)
    .where(eq(inventoryReservation.requesterId, prepared.member.id));
  expect(reservation?.status).toBe("CONFIRMED");

  // Una reserva que empieza en dos horas entra a «Te toca».
  await reserveFromApprovedList(
    { personId: prepared.member.id, ip: null },
    {
      sourceKind: prepared.source.kind,
      sourceId: prepared.source.id,
      startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
      lines: [{ itemId: prepared.itemId, quantity: 1 }],
    },
  );
  await page.goto("/app");
  const [, yourTurn] = tList("T-4890");
  const pickUp = tList("T-4891")[7].replace("{asunto}", prepared.source.label);
  await expect(
    page
      .getByRole("region", { name: yourTurn, exact: true })
      .getByRole("link", { name: pickUp })
      .first(),
  ).toBeVisible();
});

test("la VP ve la reserva en la línea de tiempo y en el Calendario", async ({ page }) => {
  const prepared = await prepare();
  await seedAppointment(prepared.member.id, prepared.current.id, "VP_ADMIN");
  const start = new Date(Date.now() + 26 * 3_600_000);
  await reserveFromApprovedList(
    { personId: prepared.member.id, ip: null },
    {
      sourceKind: prepared.source.kind,
      sourceId: prepared.source.id,
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 3 * 3_600_000).toISOString(),
      lines: [{ itemId: prepared.itemId, quantity: 1 }],
    },
  );

  await page.goto("/admin/inventario/prestamos");
  const [timelineLabel] = tList("T-5065");
  const timeline = page.getByRole("region", { name: timelineLabel });
  const bar = timeline.getByRole("link", { name: new RegExp(`^${prepared.source.label}`) });
  await expect(bar).toBeVisible();
  await expect(timeline.getByText(prepared.material)).toBeVisible();
  await expectNoViolations(page);
  await bar.click();
  await expect(page).toHaveURL(/reserva=/);
  await expect(page.getByRole("heading", { name: prepared.source.label })).toBeVisible();

  await page.goto("/admin/calendario?capas=RESERVATION&vista=mes");
  await expect(
    page.getByRole("link", { name: new RegExp(prepared.source.label) }).first(),
  ).toBeVisible();
});
