import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { session } from "@/modules/identity/schema";
import { t } from "@/shared/copy";
import { E2E_PASSWORD } from "./identities";

export async function passStepUp(page: Page, password = E2E_PASSWORD): Promise<void> {
  await page.getByLabel(t("T-2094"), { exact: true }).fill(password);
  await page.getByRole("button", { name: t("T-2095"), exact: true }).click();
}

export async function passStepUpIfNeeded(page: Page): Promise<void> {
  if (page.url().includes("/ingresar/paso")) {
    await passStepUp(page);
  }
}

/** El ingreso vale como step-up por quince minutos: lo envejece para que la casa vuelva a pedirlo. */
export async function expireStepUp(personId: string): Promise<void> {
  await getDb()
    .update(session)
    .set({ otpVerifiedAt: new Date(Date.now() - 20 * 60_000) })
    .where(eq(session.personId, personId));
}
