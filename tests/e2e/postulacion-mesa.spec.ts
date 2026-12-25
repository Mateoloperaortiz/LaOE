import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedMembershipTerm,
} from "../factories";
import { test } from "./fixtures";
import { currentTerm } from "./identities";
import { seedAccount, signInAs } from "./sessions";

test.use({ storageState: "tests/e2e/.auth/member.json" });
test("el miembro pide el aval en Comités y la VP de Gestión Humana lo decide desde la Mesa", async ({
  page,
  browser,
}) => {
  const term = await currentTerm();
  const key = randomBytes(4).toString("hex");
  const name = `Comité de postulación ${key}`;
  const committeeId = await seedCommittee(`candidatura-${key}`, name);
  const vp = await seedAccount(`vp.gh.a3.${key}@ensayo.example`, {
    firstName: "VP",
    lastName: `GH ${key}`,
    source: "E2E",
  });
  await seedAppointment(vp.personId, term.id, "VP_GH");
  await page.goto("/app/comites");
  const area = page.locator("#postulaciones");
  const [, , committeeLabel, roleLabel, submit] = tList("T-5154");
  await area.getByLabel(committeeLabel, { exact: true }).selectOption(committeeId);
  await area.getByLabel(roleLabel, { exact: true }).selectOption("LOGISTICA");
  await area.getByRole("button", { name: submit }).click();
  await expect(area.getByRole("listitem").filter({ hasText: name })).toContainText("Pendiente");
  const board = await signInAs(browser, vp, "/admin/mesa");
  await board.getByRole("link").filter({ hasText: name }).click();
  const [approve] = tList("T-5086");
  await board.getByRole("button", { name: approve, exact: true }).click();
  await expect(board.getByRole("button", { name: approve, exact: true })).toHaveCount(0);
  await page.reload();
  const decided = area.getByRole("listitem").filter({ hasText: name });
  await expect(decided).toContainText("Aprobado");
  // El expediente enseña quién decidió y en nombre de qué cargo (ADR-195).
  await expect(decided).toContainText(
    `VP GH ${key} · ${tLabels("T-444", APPOINTMENT_KINDS).VP_GH}`,
  );
});

test.describe("«reportar como activo» ya no exime del aval de postulación (ADR-209)", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("ADMIN no nombra en la mesa a la nueva reportada como activa; ella pide el aval en Mi OE y la VP de GH lo decide", async ({
    page,
    browser,
  }) => {
    const term = await currentTerm();
    const key = randomBytes(4).toString("hex");
    const slug = `reportada-${key}`;
    const name = `Comité reportado ${key}`;
    const committeeId = await seedCommittee(slug, name);
    const founder = await seedAccount(`fundadora.${key}@ensayo.example`, {
      firstName: "Fundadora",
      lastName: `Reportada ${key}`,
      source: "E2E",
    });
    await seedCommitteeMembership(founder.personId, committeeId, term.id);
    await seedMembershipTerm(founder.personId, term.id, false, { reportAsVeteran: true });
    const vp = await seedAccount(`vp.gh.${key}@ensayo.example`, {
      firstName: "VP",
      lastName: `GH ${key}`,
      source: "E2E",
    });
    await seedAppointment(vp.personId, term.id, "VP_GH");

    // Persona 360 avisa que reportarla como activa no la exime del aval.
    await page.goto(`/admin/personas/${founder.personId}?pestana=membresia&accion=condicion`);
    await expect(page.getByText(t("T-5219"))).toBeVisible();

    // ADMIN no la nombra en la mesa: es nueva para un cargo de mesa aunque la reporten como activa.
    const nameRow = page.getByRole("row", { name: new RegExp(`Reportada ${key}`) });
    const appoint = async () => {
      await page.goto(`/admin/comites/${slug}`);
      await nameRow.getByRole("link", { name: tList("T-2152")[1] }).click();
      const panel = page.getByRole("dialog");
      await panel.getByLabel("Logística", { exact: true }).check();
      await panel.getByRole("button", { name: t("T-253") }).click();
      return panel;
    };
    const refused = await appoint();
    await expect(refused.getByRole("alert")).toContainText(tList("T-2281")[2]);

    // Ella pide el aval desde Comités en Mi OE.
    const mine = await signInAs(browser, founder, "/app/comites");
    const area = mine.locator("#postulaciones");
    const [, , committeeLabel, roleLabel, submit] = tList("T-5154");
    await area.getByLabel(committeeLabel, { exact: true }).selectOption(committeeId);
    await area.getByLabel(roleLabel, { exact: true }).selectOption("LOGISTICA");
    await area.getByRole("button", { name: submit }).click();
    await expect(area.getByRole("listitem").filter({ hasText: name })).toContainText("Pendiente");

    // ADMIN ve la postulación y no la decide.
    const [approve, , , decidedBy] = tList("T-5086");
    await page.goto("/admin/avales");
    await page
      .getByRole("link")
      .filter({ hasText: `Reportada ${key}` })
      .click();
    await expect(
      page.getByText(decidedBy.replace("{cargo}", tLabels("T-444", APPOINTMENT_KINDS).VP_GH)),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: approve, exact: true })).toHaveCount(0);

    // La VP de Gestión Humana, que no es ADMIN, la avala desde su Mesa.
    const board = await signInAs(browser, vp, "/admin/mesa");
    await board
      .getByRole("link")
      .filter({ hasText: `Reportada ${key}` })
      .click();
    await board.getByRole("button", { name: approve, exact: true }).click();
    await expect(board.getByRole("button", { name: approve, exact: true })).toHaveCount(0);
    await mine.reload();
    await expect(area.getByRole("listitem").filter({ hasText: name })).toContainText("Aprobado");

    // Con el aval, el nombramiento entra.
    await appoint();
    await expect(page.getByText(t("T-259"))).toBeVisible();
    await expect(nameRow).toContainText("Logística");
  });
});
