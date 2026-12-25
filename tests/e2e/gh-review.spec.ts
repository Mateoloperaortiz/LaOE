import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { pendingCandidacies, requestCandidacyAs } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedConsent,
  seedCredential,
  seedMember,
} from "../factories";
import { test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

test("GH prepara una consulta y contrasta una respuesta sin decidir la postulación", async ({
  page,
}) => {
  const term = await getCurrentTerm();
  if (!term) throw new Error("Falta el semestre de pruebas");
  const email = "vp-revision@ensayo.example";
  const password = randomBytes(18).toString("base64url");
  const vp = await seedMember(email);
  await seedCredential(vp, password);
  await seedConsent(vp);
  await seedAppointment(vp, term.id, "VP_GH");
  const personId = await seedMember("aspirante@ensayo.example", {
    firstName: "Aspirante",
    lastName: "Ficticio",
  });
  const committeeId = await seedCommittee("revision-gh", "Comité de prueba");
  const { id } = await requestCandidacyAs(
    { personId, ip: null },
    { termId: term.id, roleCode: "LOGISTICA", committeeId },
  );
  const target = `/admin/avales?postulacion=${id}`;
  await page.goto(`/ingresar?next=${encodeURIComponent(target)}`);
  await page.getByLabel(t("T-042")).fill(email);
  await page.getByLabel(t("T-2094"), { exact: true }).fill(password);
  await page.getByRole("button", { name: t("T-2095"), exact: true }).click();
  await page.getByText(t("T-5760"), { exact: true }).click();
  const field = page.getByLabel(t("T-5763"), { exact: true });
  await field.fill("Correo de alguien@ensayo.example");
  await page.getByRole("button", { name: t("T-5767") }).click();
  await expect(page.getByText(t("T-5768"))).toBeVisible();
  const rule = "La solicitud identifica el cargo y el comité";
  await field.fill(rule);
  await page.getByRole("button", { name: t("T-5767") }).click();
  await page.getByRole("combobox", { name: new RegExp(rule) }).selectOption({ label: t("T-5773") });
  await page.getByRole("button", { name: t("T-5777") }).click();
  const packet = await page.getByLabel(t("T-5778"), { exact: true }).inputValue();
  expect(packet).toContain(rule);
  for (const secret of [id, personId, committeeId, "Aspirante", "Ficticio", "Comité de prueba"])
    expect(packet).not.toContain(secret);
  const copy = page.getByRole("button", { name: t("T-5780") });
  await expect(copy).toBeDisabled();
  await page.getByLabel(t("T-5779")).check();
  await expect(copy).toBeEnabled();
  const { codigo } = JSON.parse(packet.slice(packet.indexOf("{")));
  const answer = JSON.stringify({
    codigo,
    resumen: "Resumen de prueba",
    recomendacion: "APROBAR",
    fundamento: "C1 tiene respaldo directo.",
  });
  await page.getByLabel(t("T-5784")).fill(answer);
  await page.getByRole("button", { name: t("T-5785") }).click();
  await expect(page.getByText(t("T-5788"))).toBeVisible();
  await expect(page.locator("#aval-motivo")).toHaveValue("");
  await page.getByRole("combobox", { name: new RegExp(rule) }).selectOption({ label: t("T-5776") });
  await expect(page.getByText(t("T-5788"))).toHaveCount(0);
  await page.getByRole("button", { name: t("T-5777") }).click();
  await page.getByLabel(t("T-5779")).check();
  await page.getByLabel(t("T-5784")).fill(answer);
  await page.getByRole("button", { name: t("T-5785") }).click();
  await expect(page.getByText(t("T-5786"))).toBeVisible();
  expect((await pendingCandidacies()).some((row) => row.id === id)).toBe(true);
});
