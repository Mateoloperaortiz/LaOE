import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { createItemAs, readCatalog, setReservationGrantAs } from "@/modules/inventory";
import {
  inventoryIncident,
  inventoryItem,
  inventoryReservation,
  inventoryReservationLine,
} from "@/modules/inventory/schema";
import { listLogisticsSources } from "@/modules/people";
import { person, sanction } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedWorkGroupMembership,
} from "../factories";
import { reserveFromApprovedList } from "../factories/inventory-loan";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson, workCommitteeId } from "./identities";

// El CML en el modo de campo (ADR-150, ADR-191): el miembro de pruebas es del CML solo durante la
// prueba. Entra a la Operación derecho al modo de campo, entrega una reserva leyendo la etiqueta
// (con la señal caída a mitad de camino) y recibe una devolución parcial con daño.

test.use({ storageState: "tests/e2e/.auth/member.json" });

const stamp = randomBytes(3).toString("hex");

test("el CML entrega con la señal caída y recibe una devolución parcial con daño", async ({
  page,
  context,
}) => {
  const member = await memberPerson();
  const current = await currentTerm();
  const vp = await seedMember(`e2e-vp-cml-${stamp}@eafit.edu.co`, {
    firstName: "Vicepresidencia",
    lastName: `CML ${stamp}`,
    source: "E2E",
  });
  await seedAppointment(vp, current.id, "VP_ADMIN");
  const director = await seedMember(`e2e-director-cml-${stamp}@eafit.edu.co`, {
    firstName: "Dirección",
    lastName: `Logística ${stamp}`,
    source: "E2E",
  });
  await getDb()
    .update(person)
    .set({ cardUid: `CC ${stamp.slice(0, 2).toUpperCase()} 0D 0E` })
    .where(eq(person.id, director));
  const committee = await seedCommittee(`e2e-cml-${stamp}`, `Comité CML ${stamp}`);
  await seedCommitteeMembership(director, committee, current.id, "LOGISTICA");
  const source = (await listLogisticsSources(director)).find(
    (row) => row.committeeId === committee,
  );
  if (!source) throw new Error("Falta el cargo logístico sintético");
  await setReservationGrantAs(
    { personId: vp, ip: null },
    { sourceKind: source.kind, sourceId: source.id, enabled: true },
  );
  const created = await createItemAs(
    { personId: vp, ip: null },
    {
      name: `Cables CML ${stamp}`,
      mode: "QUANTITY",
      total: 2,
      location: "Bodega sintética",
      box: "Caja E2E",
    },
  );
  const reservation = await reserveFromApprovedList(
    { personId: director, ip: null },
    {
      sourceKind: source.kind,
      sourceId: source.id,
      startsAt: new Date(Date.now() + 60_000).toISOString(),
      endsAt: new Date(Date.now() + 3_600_000).toISOString(),
      lines: [{ itemId: created.id, quantity: 2 }],
    },
  );
  // Ya pasó la hora de recoger.
  await getDb()
    .update(inventoryReservation)
    .set({ startsAt: new Date(Date.now() - 60_000) })
    .where(eq(inventoryReservation.id, reservation.id));
  await seedWorkGroupMembership(await workCommitteeId("CML"), member.id);
  const item = (await readCatalog()).find((row) => row.id === created.id);
  if (!item) throw new Error("Falta la etiqueta del material sintético");

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/campo$/);
  await expect(page.locator('a[href="/admin/personas"]')).toHaveCount(0);
  const [todayInventory, deliver] = tList("T-5070");
  const block = page.getByRole("region", { name: todayInventory });
  await block.getByRole("link", { name: deliver }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: t("T-4301") })).toBeVisible();

  await page.getByLabel(t("T-4369"), { exact: true }).fill(item.barcode.toLowerCase());
  await page.getByRole("button", { name: t("T-4370"), exact: true }).click();
  const last = page.getByRole("region", { name: t("T-5071") });
  await expect(last.getByText("Bodega sintética · Caja E2E")).toBeVisible();
  await expectNoViolations(page);

  // El borrador vive en el teléfono: sobrevive a una recarga.
  await page.reload();
  await expect(page.getByText(t("T-5072"))).toBeVisible();
  await expect(
    page.getByRole("region", { name: t("T-4374") }).getByText(item.barcode),
  ).toBeVisible();

  // Sin señal, la entrega queda pendiente y sale sola cuando vuelve.
  await context.setOffline(true);
  await page.getByRole("button", { name: t("T-4375"), exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(t("T-5073"));
  await context.setOffline(false);
  await expect(page.getByRole("main").getByRole("status")).toHaveText(t("T-4302"));
  const [delivered] = await getDb()
    .select()
    .from(inventoryReservation)
    .where(eq(inventoryReservation.id, reservation.id));
  expect(delivered?.status).toBe("OUT");

  // Devolución parcial: uno vuelve, y con daño.
  await expect(page.getByRole("button", { name: t("T-4376"), exact: true })).toBeVisible();
  await page.getByLabel(t("T-4369"), { exact: true }).fill(item.barcode);
  await page.getByRole("button", { name: t("T-4370"), exact: true }).click();
  await page.getByLabel(t("T-4378"), { exact: true }).fill("1");
  await page.getByLabel(t("T-4379"), { exact: true }).fill("1");
  await page
    .getByRole("textbox", { name: t("T-4380"), exact: true })
    .fill("El cable volvió con el conector roto");
  await page.getByRole("button", { name: t("T-4376"), exact: true }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(t("T-4302"));
  const [line] = await getDb()
    .select()
    .from(inventoryReservationLine)
    .where(eq(inventoryReservationLine.reservationId, reservation.id));
  expect(line?.returned).toBe(1);
  const [damaged] = await getDb().select().from(inventoryItem).where(eq(inventoryItem.id, item.id));
  expect(damaged?.quarantined).toBe(1);
  const incidents = await getDb()
    .select()
    .from(inventoryIncident)
    .where(eq(inventoryIncident.reservationId, reservation.id));
  expect(incidents.length).toBeGreaterThan(0);
  const sanctions = await getDb().select().from(sanction).where(eq(sanction.personId, director));
  expect(sanctions).toHaveLength(0);
});
