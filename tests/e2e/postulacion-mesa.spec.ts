import { randomBytes } from "node:crypto";
import { type Browser, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { appointment } from "@/modules/people/schema";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedConsent,
  seedCredential,
  seedMember,
  seedMembershipTerm,
} from "../factories";
import { test } from "./fixtures";

test.use({ storageState: "tests/e2e/.auth/member.json" });
test("el miembro pide el aval en Comités y la VP de Gestión Humana lo decide desde la Mesa", async ({
  page,
  browser,
}) => {
  const term = await getCurrentTerm();
  if (!term) throw new Error("Falta el semestre de pruebas");
  const key = randomBytes(4).toString("hex");
  const password = randomBytes(18).toString("base64url");
  const name = `Comité de postulación ${key}`;
  const committee = await seedCommittee(`candidatura-${key}`, name);
  const vpEmail = `vp.gh.a3.${key}@ensayo.example`;
  const vpFullName = `VP GH ${key}`;
  const vpId = await seedMember(vpEmail, { firstName: "VP", lastName: `GH ${key}`, source: "E2E" });
  await seedCredential(vpId, password);
  await seedConsent(vpId);
  const seat = await seedAppointment(vpId, term.id, "VP_GH");
  let boardContext: Awaited<ReturnType<Browser["newContext"]>> | null = null;
  try {
    await page.goto("/app/comites");
    const area = page.locator("#postulaciones");
    const [, , committeeLabel, roleLabel, submit] = tList("T-5154");
    await area.getByLabel(committeeLabel, { exact: true }).selectOption(committee);
    await area.getByLabel(roleLabel, { exact: true }).selectOption("LOGISTICA");
    await area.getByRole("button", { name: submit }).click();
    await expect(area.getByRole("listitem").filter({ hasText: name })).toContainText("Pendiente");
    const board = await signIn(browser, page.url(), vpEmail, password, "/admin/mesa");
    boardContext = board.context();
    await board.getByRole("link").filter({ hasText: name }).click();
    const [approve] = tList("T-5086");
    await board.getByRole("button", { name: approve, exact: true }).click();
    await expect(board.getByRole("button", { name: approve, exact: true })).toHaveCount(0);
    await page.reload();
    const decided = area.getByRole("listitem").filter({ hasText: name });
    await expect(decided).toContainText("Aprobado");
    // El expediente enseña quién decidió y en nombre de qué cargo (ADR-195 regla 1).
    await expect(decided).toContainText(
      `${vpFullName} · ${tLabels("T-444", APPOINTMENT_KINDS).VP_GH}`,
    );
  } finally {
    await boardContext?.close();
    await getDb().delete(appointment).where(eq(appointment.id, seat));
    await closeDb();
  }
});

/** Una identidad sintética con contraseña propia y su sesión en un contexto aparte. */
async function signIn(
  browser: Browser,
  origin: string,
  email: string,
  password: string,
  to: string,
) {
  const page = await (
    await browser.newContext({ storageState: { cookies: [], origins: [] } })
  ).newPage();
  await page.goto(new URL(`/ingresar?next=${encodeURIComponent(to)}`, origin).href);
  await page.getByLabel(t("T-042")).fill(email);
  await page.getByLabel(t("T-2094"), { exact: true }).fill(password);
  await page.getByRole("button", { name: t("T-2095"), exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === to);
  return page;
}

test.describe("«reportar como activo» ya no exime del aval de postulación (ADR-209)", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("ADMIN no nombra en la mesa a la nueva reportada como activa; ella pide el aval en Mi OE y la VP de GH lo decide", async ({
    page,
    browser,
  }) => {
    const term = await getCurrentTerm();
    if (!term) throw new Error("Falta el semestre de pruebas");
    const key = randomBytes(4).toString("hex");
    const password = randomBytes(18).toString("base64url");
    const slug = `reportada-${key}`;
    const name = `Comité reportado ${key}`;
    const committeeId = await seedCommittee(slug, name);
    const founder = await seedMember(`fundadora.${key}@ensayo.example`, {
      firstName: "Fundadora",
      lastName: `Reportada ${key}`,
      source: "E2E",
    });
    await seedCredential(founder, password);
    await seedConsent(founder);
    await seedCommitteeMembership(founder, committeeId, term.id);
    await seedMembershipTerm(founder, term.id, false, { reportAsVeteran: true });
    const vpEmail = `vp.gh.${key}@ensayo.example`;
    const vp = await seedMember(vpEmail, { firstName: "VP", lastName: `GH ${key}`, source: "E2E" });
    await seedCredential(vp, password);
    await seedConsent(vp);
    await seedAppointment(vp, term.id, "VP_GH");
    await closeDb();

    // Persona 360 avisa que reportarla como activa no la exime del aval.
    await page.goto(`/admin/personas/${founder}?pestana=membresia&accion=condicion`);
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
    const mine = await signIn(
      browser,
      page.url(),
      `fundadora.${key}@ensayo.example`,
      password,
      "/app/comites",
    );
    const area = mine.locator("#postulaciones");
    const [, , committeeLabel, roleLabel, submit] = tList("T-5154");
    await area.getByLabel(committeeLabel, { exact: true }).selectOption(committeeId);
    await area.getByLabel(roleLabel, { exact: true }).selectOption("LOGISTICA");
    await area.getByRole("button", { name: submit }).click();
    await expect(area.getByRole("listitem").filter({ hasText: name })).toContainText("Pendiente");

    // ADMIN ve la postulación y no la decide.
    const [approve, , , loDecide] = tList("T-5086");
    await page.goto("/admin/avales");
    await page
      .getByRole("link")
      .filter({ hasText: `Reportada ${key}` })
      .click();
    await expect(
      page.getByText(loDecide.replace("{cargo}", tLabels("T-444", APPOINTMENT_KINDS).VP_GH)),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: approve, exact: true })).toHaveCount(0);

    // La VP de Gestión Humana, que no es ADMIN, la avala desde su Mesa.
    const board = await signIn(browser, page.url(), vpEmail, password, "/admin/mesa");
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
    await mine.context().close();
    await board.context().close();
  });
});
