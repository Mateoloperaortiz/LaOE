import { randomBytes } from "node:crypto";
import { type Browser, expect, type Page } from "@playwright/test";
import { SYSTEM_ACTOR } from "@/db/tx";
import { issueAccessGrantAs } from "@/modules/identity/domain/access-grant";
import { t } from "@/shared/copy";
import { seedCredential } from "../factories";
import { seedMemberWithConsent } from "../factories/consented-member";
import { E2E_CODE } from "./identities";
import { passStepUp } from "./stepup";

const SESSIONS = {
  admin: "tests/e2e/.auth/admin.json",
  member: "tests/e2e/.auth/member.json",
  visitor: { cookies: [], origins: [] },
};

/** Una página nueva con otra sesión; `fixtures.ts` cierra su contexto al terminar la prueba. */
export async function openAs(browser: Browser, who: keyof typeof SESSIONS): Promise<Page> {
  const context = await browser.newContext({ storageState: SESSIONS[who] });
  return context.newPage();
}

/** Un miembro activo con contraseña propia y autorización, listo para `signInAs`. */
export async function seedAccount(
  email: string,
  overrides?: Parameters<typeof seedMemberWithConsent>[1],
) {
  const password = randomBytes(18).toString("base64url");
  const personId = await seedMemberWithConsent(email, overrides);
  await seedCredential(personId, password);
  return { personId, email, password };
}

/** Entra con su contraseña quien no tiene sesión guardada, en un contexto aparte. */
export async function signInAs(
  browser: Browser,
  account: { email: string; password: string },
  destination: string,
): Promise<Page> {
  const page = await openAs(browser, "visitor");
  await page.goto(`/ingresar?next=${encodeURIComponent(destination)}`);
  await page.getByLabel(t("T-042")).fill(account.email);
  await passStepUp(page, account.password);
  await expect(page).toHaveURL((url) => url.pathname === new URL(destination, url).pathname);
  return page;
}

/** Pide el código al correo y entra con el fijo de las pruebas. */
export async function signInWithCode(
  page: Page,
  email: string,
  path = "/ingresar/codigo",
): Promise<void> {
  await page.goto(path);
  await page.getByLabel(t("T-042")).fill(email);
  await page.getByRole("button", { name: t("T-043") }).click();
  await page.getByLabel(t("T-238")).fill(E2E_CODE);
  await page.getByRole("button", { name: t("T-046"), exact: true }).click();
}

/** Abre el enlace de activación de la persona y elige su contraseña, en un contexto aparte. */
export async function activateAs(browser: Browser, personId: string): Promise<Page> {
  const { token } = await issueAccessGrantAs(SYSTEM_ACTOR, { personId, kind: "ACTIVATION" });
  const page = await openAs(browser, "visitor");
  await page.goto(`/activar/${token}`);
  await page.getByLabel(t("T-2103")).fill("colibrí de páramo 52");
  await page.getByLabel(t("T-2104")).fill("colibrí de páramo 52");
  await page.getByRole("button", { name: t("T-2106") }).click();
  return page;
}
