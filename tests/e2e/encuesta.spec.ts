import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { createSurveyInvites } from "@/modules/participation";
import { occasion } from "@/modules/participation/schema";
import { t, tList } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { addFormField } from "./form-fields";
import { drainEvents } from "./outbox";
import { openAs } from "./sessions";

// Encuesta tras la ocasión (ADR-038, "listo cuando" de la fase 6): ADMIN arma un formulario e2e-
// con calificación y texto y una ocasión con encuesta; el miembro registra asistencia; ADMIN
// cierra; la prueba crea la invitación con el token en claro y drena el outbox; el miembro responde
// y la consola muestra el agregado. El miembro usa su sesión guardada en un contexto aparte para no
// gastar códigos de ingreso que otras pruebas necesitan.

const stamp = Date.now().toString(36);
const FORM_SLUG = `e2e-encuesta-${stamp}`;
const OCCASION = `e2e-encuesta-${stamp}`;

function oneHourAgo(): string {
  const local = new Date(Date.now() - 5 * 60 * 60_000 - 60 * 60_000);
  return local.toISOString().slice(0, 16);
}

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("la encuesta de una ocasión cerrada llega a su asistente y el agregado aparece en la consola", async ({
  page,
  browser,
}) => {
  // 1. ADMIN: el formulario de miembros con calificación y comentario.
  await page.goto("/admin/formularios");
  await page.getByRole("link", { name: t("T-251") }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel(new RegExp(tList("T-910")[0])).fill(FORM_SLUG);
  await panel.getByLabel(tList("T-910")[1], { exact: true }).fill(`e2e Encuesta ${stamp}`);
  await panel.getByLabel(tList("T-910")[3]).selectOption("MEMBERS");
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await page.getByRole("link", { name: `e2e Encuesta ${stamp}` }).click();
  await addFormField(page, {
    key: "calif",
    label: "¿Cómo estuvo?",
    type: "RATING",
    required: true,
  });
  await addFormField(page, { key: "comentario", label: "Comentario", type: "TEXTAREA" });

  // 2. ADMIN: la ocasión con esa encuesta, abierta y con el registro en ventana.
  await page.goto("/admin/ocasiones");
  await page.getByRole("link", { name: t("T-251") }).click();
  const occasionDialog = page.getByRole("dialog");
  await occasionDialog.getByLabel(tList("T-563")[0]).fill(OCCASION);
  await occasionDialog.getByLabel(tList("T-563")[7]).fill(oneHourAgo());
  await occasionDialog
    .getByLabel(t("T-1158"))
    .selectOption({ label: `e2e Encuesta ${stamp} (${FORM_SLUG})` });
  await occasionDialog.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  const adminRow = page.getByRole("row", { name: new RegExp(OCCASION) });
  await adminRow.getByRole("button", { name: tList("T-569")[0], exact: true }).click();
  await expect(adminRow.getByText(tList("T-568")[1])).toBeVisible();
  const [row] = await getDb()
    .select({ id: occasion.id, publicId: occasion.publicId })
    .from(occasion)
    .where(eq(occasion.title, OCCASION));
  expect(row).toBeDefined();
  const member = await openAs(browser, "member");
  await member.goto(`/a/${row?.publicId}`);
  await member.getByRole("button", { name: t("T-091") }).click();
  await expect(
    member
      .getByText(
        new RegExp(
          [
            copyPattern("T-092").source.split(".+?")[0],
            copyPattern("T-093").source,
            copyPattern("T-094").source,
            copyPattern("T-095").source,
          ].join("|"),
          "i",
        ),
      )
      .first(),
  ).toBeVisible();

  // 4. ADMIN cierra; la invitación con token en claro sale de la prueba; el outbox manda el push.
  await page.goto("/admin/ocasiones");
  const close = page.getByRole("row", { name: new RegExp(OCCASION) });
  await close.getByRole("button", { name: tList("T-569")[1], exact: true }).click();
  await expect(close.getByText(tList("T-568")[2])).toBeVisible();
  const invites = await createSurveyInvites(row?.id ?? "");
  const token = invites.created[0]?.token ?? "";
  expect(token).not.toBe("");
  await drainEvents();

  // 5. El miembro responde: 5 y un comentario; una segunda visita dice que ya respondió.
  await member.goto(`/app/encuesta/${token}`);
  await expect(member.getByRole("heading", { level: 1 })).toHaveText(
    t("T-1095", { actividad: OCCASION }),
  );
  await expectNoViolations(member);
  await member.getByLabel("5", { exact: true }).check();
  await member.getByLabel("Comentario").fill("Muy bien");
  await member.getByRole("button", { name: t("T-1097") }).click();
  await expect(member.getByText(copyPattern("T-1098"))).toBeVisible();
  await member.goto(`/app/encuesta/${token}`);
  await expect(member.getByText(t("T-1099"))).toBeVisible();

  // 6. ADMIN: la consola muestra el agregado y esconde el comentario por pocas respuestas.
  await page.goto(`/admin/ocasiones/${row?.id}`);
  const survey = page.getByRole("region", { name: t("T-1161") });
  await survey.locator("summary").click();
  await expect(survey.getByText(t("T-1162", { respondieron: 1, invitados: 1 }))).toBeVisible();
  await expect(survey.getByText(t("T-1164", { promedio: "5.0" }))).toBeVisible();
  await expect(survey.getByText(copyPattern("T-1165", { n: 3 }))).toBeVisible();
  await expect(survey.getByText("Muy bien")).toHaveCount(0);
  await expectNoViolations(page);
});
