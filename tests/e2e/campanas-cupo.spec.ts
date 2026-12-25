import { expect } from "@playwright/test";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { appConfig, auditLog } from "@/modules/system/schema";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  seedCampaign,
  seedCampaignRecipients,
  seedConfig,
  seedEmailTemplate,
  seedSegment,
} from "../factories";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { adminPerson, memberPerson } from "./identities";

// El cupo de correo (ADR-116): una campaña en curso con un destinatario pendiente y un corte por
// cuota vigente. La campaña dice cuántos faltan, por qué esperan y hasta cuándo; la pantalla del
// cupo muestra el corte con su causa, guarda el margen y levanta el corte, y la campaña deja de
// decir que espera.
//
// La suite corre con el mailer de consola, que no lleva cupo del día: el corte se siembra a nombre de
// ese transporte, que es el que detiene los lotes de este servidor. La cuenta del cupo del día de
// Resend se prueba en `tests/integration/campaigns-quota-status.test.ts`.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const NAME = `e2e-cupo-${Date.now().toString(36)}`;
const CUT_KEY = "campaigns.quotaCut";
const RESERVE_KEY = "campaigns.transactionalReserve";

interface Seeded {
  campaignId: string;
  adminId: string;
  /** La hora del lote que recibió el rechazo y el final del corte. */
  at: Date;
  until: Date;
}

async function seed(): Promise<Seeded> {
  const { id: adminId } = await adminPerson();
  const { id: memberId } = await memberPerson();
  const templateId = await seedEmailTemplate(NAME, {
    name: NAME,
    subject: "Prueba del cupo",
    body: "Texto sintético.",
  });
  const audienceId = await seedSegment(NAME);
  const at = new Date(Date.now() - 10 * 60_000);
  at.setUTCSeconds(0, 0);
  const until = new Date(at.getTime() + 6 * 3_600_000);
  const campaignId = await seedCampaign(NAME, templateId, audienceId, {
    status: "SENDING",
    scheduledAt: at,
    startedAt: at,
    totalCount: 2,
    sentCount: 1,
  });
  await seedCampaignRecipients(campaignId, [
    { personId: adminId, status: "SENT", sentAt: at },
    { personId: memberId, status: "PENDING" },
  ]);
  const cut = {
    provider: "console",
    reason: "DAILY",
    at: at.toISOString(),
    until: until.toISOString(),
  };
  await seedConfig(CUT_KEY, cut);
  return {
    campaignId,
    adminId,
    at,
    until,
  };
}

test("una campaña que espera cupo lo dice, y el ADMIN ve el cupo, cambia el margen y levanta el corte", async ({
  page,
}) => {
  const seeded = await seed();
  const provider = tList("T-3226")[0];
  const cause = tList("T-3225")[1];
  const [marginField = "", saveMargin = ""] = tList("T-3232");
  const route = `/admin/campanas/${seeded.campaignId}`;
  await test.step("la campaña dice cuántos faltan, por qué esperan y hasta cuándo", async () => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
    await expect(page.getByText(copyPattern("T-1124"))).toBeVisible();
    await expect(page.getByText(t("T-3219", { n: 1 }))).toBeVisible();
    await expect(
      page.getByText(
        t("T-3220", { proveedor: provider, causa: cause, fecha: formatDateTime(seeded.until) }),
      ),
    ).toBeVisible();
    await expectNoViolations(page);
  });

  await test.step("el cupo de correo muestra el corte con su causa y de cuándo a cuándo va", async () => {
    await page.getByRole("link", { name: t("T-3224") }).click();
    await expect(page).toHaveURL(/\/admin\/campanas\/cupo$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-3224"));
    await expect(
      page.getByText(
        t("T-3237", {
          proveedor: provider,
          causa: cause,
          desde: formatDateTime(seeded.at),
          hasta: formatDateTime(seeded.until),
        }),
      ),
    ).toBeVisible();
    await expect(page.getByText(t("T-3230", { proveedor: provider }))).toBeVisible();
    await expectNoViolations(page);
  });

  await test.step("el margen se guarda desde la pantalla", async () => {
    await page.getByLabel(marginField).fill("40");
    await page.getByRole("button", { name: saveMargin }).click();
    await expect(page.getByText(t("T-3234", { n: 40 }))).toBeVisible();
    await expect(page.getByLabel(marginField)).toHaveValue("40");
    const [reserve] = await getDb()
      .select({ value: appConfig.value })
      .from(appConfig)
      .where(eq(appConfig.key, RESERVE_KEY));
    expect(reserve?.value).toBe(40);
  });

  await test.step("levantar el corte lo quita de la pantalla y deja las dos acciones en la auditoría", async () => {
    await page.getByRole("button", { name: t("T-3238") }).click();
    await expect(page.getByText(t("T-3240"))).toBeVisible();
    await expect(page.getByText(t("T-3236"))).toBeVisible();
    await expect(page.getByRole("button", { name: t("T-3238") })).toHaveCount(0);
    const audits = await getDb()
      .select({ entityId: auditLog.entityId })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "config.updated"),
          eq(auditLog.actorId, seeded.adminId),
          inArray(auditLog.entityId, [CUT_KEY, RESERVE_KEY]),
        ),
      );
    expect(audits.map((row) => row.entityId).sort()).toEqual([CUT_KEY, RESERVE_KEY].sort());
  });

  await test.step("la campaña ya no dice que espera, y se puede cancelar", async () => {
    await page.goto(route);
    await expect(page.getByText(t("T-3219", { n: 1 }))).toBeVisible();
    await expect(page.getByText(t("T-3223"))).toBeVisible();
    await expect(page.getByText(copyPattern("T-3220"))).toHaveCount(0);
    await page.getByRole("button", { name: t("T-1132") }).click();
    await expect(page.getByText(t("T-1141"))).toBeVisible();
  });
});
