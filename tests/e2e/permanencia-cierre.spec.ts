import { expect } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { applyDecisions, recomputeSnapshots } from "@/modules/permanence";
import { permanenceDecision } from "@/modules/permanence/schema";
import { t, tList } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import {
  E2E_CLOSING_EMAIL,
  E2E_CLOSING_TERM,
  E2E_PERMANENCE_TERM,
  personByEmail,
  termByCode,
} from "./identities";

// Cierre de permanencia como ADMIN (ADR-036) sobre el término 2019-1 que el global-setup deja con
// los puntos cerrados y una persona desechable sin tabla: la propuesta es salir de la OE. El job no
// corre en el e2e (JOBS_ENABLED=false): la prueba llama `applyDecisions` como en medios.spec.
test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("GH cambia una propuesta con motivo, aplica el cierre con step-up y la decisión llega a la persona", async ({
  page,
}) => {
  const { id: termId } = await termByCode(E2E_PERMANENCE_TERM);
  const { id: nextTermId } = await termByCode(E2E_CLOSING_TERM);
  const { id: personId } = await personByEmail(E2E_CLOSING_EMAIL);
  await recomputeSnapshots(termId);
  await page.goto(`/admin/permanencia/cierre?termId=${termId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-798"));
  const row = page.getByRole("listitem").filter({ hasText: "Cierre E2E" }).first();
  await expect(row.getByText(copyPattern("T-164", { estado: tList("T-802")[3] }))).toBeVisible();
  await expectNoViolations(page);

  // Cambiar sin motivo se rechaza; con motivo queda confirmada y marcada por quién.
  await row.getByRole("link", { name: tList("T-803")[1] }).click();
  const panel = page.getByRole("dialog");
  await panel
    .getByLabel(new RegExp(`^${tList("T-804")[0]} · (?!Cierre E2E)`))
    .selectOption("PROBATION");
  await panel.getByRole("button", { name: tList("T-803")[0] }).click();
  await expect(page.getByText(t("T-805")).first()).toBeVisible();
  await page.waitForURL((url) => url.searchParams.has("error"));
  // La validación redirige y reinicia los controles no gestionados por React. Abrimos el documento
  // ya redirigido antes de editar: un mensaje visible aún puede preceder al reset del formulario.
  await page.reload();
  const correction = page.getByRole("dialog");
  const decision = correction.getByLabel(new RegExp(`^${tList("T-804")[0]} · (?!Cierre E2E)`));
  const reason = correction.getByLabel(tList("T-804")[1]);
  await decision.selectOption("PROBATION");
  await reason.fill("e2e: se queda en prueba");
  await expect(decision).toHaveValue("PROBATION");
  await expect(reason).toHaveValue("e2e: se queda en prueba");
  await correction.getByRole("button", { name: tList("T-803")[0] }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await expect(page.getByText(copyPattern("T-817"))).toBeVisible();
  await expect(page.getByRole("link", { name: tList("T-803")[2] })).toHaveCount(0);
  const decisions = await getDb()
    .select({ decision: permanenceDecision.decision, reason: permanenceDecision.reason })
    .from(permanenceDecision)
    .where(and(eq(permanenceDecision.termId, termId), eq(permanenceDecision.personId, personId)));
  expect(decisions).toEqual(
    expect.arrayContaining([
      { decision: "PROBATION", reason: "e2e: se queda en prueba" },
      { decision: "EXIT_OE", reason: "e2e: se queda en prueba" },
    ]),
  );

  // Aplicar: el panel resume las salidas y el cierre queda estampado; el job aplica las decisiones.
  await page.getByRole("link", { name: tList("T-803")[3] }).click();
  await expect(
    page.getByRole("dialog").getByText(copyPattern("T-809", { término: "2019-1" })),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: tList("T-803")[3] })
    .click();
  await expect(page.getByText(t("T-811"))).toBeVisible();
  await expect(page.getByText(t("T-810", { n: 0, m: 2 }))).toBeVisible();
  expect(await applyDecisions(termId, nextTermId)).toBe(2);
  await page.reload();
  await expect(page.getByText(t("T-810", { n: 2, m: 2 }))).toBeVisible();
  await expect(page.getByRole("link", { name: tList("T-803")[3] })).toHaveCount(0);
  await expectNoViolations(page);

  // La Persona 360 muestra la decisión confirmada y la baja por permanencia.
  await page.goto(`/admin/personas/${personId}?pestana=permanencia&semestre=${termId}`);
  await expect(page.getByRole("heading", { name: tList("T-829")[2] })).toBeVisible();
  await expect(
    page.getByText(
      copyPattern("T-831", { decisión: tList("T-802")[3], motivo: "e2e: se queda en prueba" }),
    ),
  ).toBeVisible();
  await page.goto(`/admin/personas/${personId}`);
  await expect(page.getByText(tList("T-381")[3]).first()).toBeVisible();
});
