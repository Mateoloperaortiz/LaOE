import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { tLabels, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedConsent,
  seedCredential,
  seedMember,
} from "../factories";
import { test } from "./fixtures";
import { signInAs } from "./sessions";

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
  await seedAppointment(vpId, term.id, "VP_GH");
  await page.goto("/app/comites");
  const area = page.locator("#postulaciones");
  const [, , committeeLabel, roleLabel, submit] = tList("T-5154");
  await area.getByLabel(committeeLabel, { exact: true }).selectOption(committee);
  await area.getByLabel(roleLabel, { exact: true }).selectOption("LOGISTICA");
  await area.getByRole("button", { name: submit }).click();
  await expect(area.getByRole("listitem").filter({ hasText: name })).toContainText("Pendiente");
  const board = await signInAs(browser, { email: vpEmail, password }, "/admin/mesa");
  await board.getByRole("link").filter({ hasText: name }).click();
  const [approve] = tList("T-5086");
  await board.getByRole("button", { name: approve, exact: true }).click();
  await expect(board.getByRole("button", { name: approve, exact: true })).toHaveCount(0);
  await page.reload();
  const decided = area.getByRole("listitem").filter({ hasText: name });
  await expect(decided).toContainText("Aprobado");
  // El expediente enseña quién decidió y en nombre de qué cargo (ADR-195).
  await expect(decided).toContainText(
    `${vpFullName} · ${tLabels("T-444", APPOINTMENT_KINDS).VP_GH}`,
  );
});
