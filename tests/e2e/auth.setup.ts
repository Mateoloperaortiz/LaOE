import { expect, test as setup } from "@playwright/test";
import { t } from "@/shared/copy";
import { saveBaseline } from "./database";
import { E2E_EMAIL, E2E_MEMBER_EMAIL, E2E_PASSWORD } from "./identities";
import { drainEvents } from "./outbox";

setup.afterAll(async () => {
  await drainEvents();
  await saveBaseline();
});

// Entra una vez por identidad con la contraseña propia (ADR-051) y guarda la sesión. Con
// contraseña ya no hay que esquivar el límite de cinco códigos por correo cada 15 minutos.
async function signIn(
  page: import("@playwright/test").Page,
  email: string,
  recipient: string,
  remember: boolean,
): Promise<void> {
  await page.goto(`/ingresar?next=${encodeURIComponent(recipient)}`);
  await page.getByLabel(t("T-042")).fill(email);
  await page.getByLabel(t("T-2094"), { exact: true }).fill(E2E_PASSWORD);
  if (remember) {
    await page.getByLabel(t("T-047")).check();
  }
  await page.getByRole("button", { name: t("T-2095"), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${recipient.replace("/", "\\/")}$`));
}

setup("entra como admin de pruebas", async ({ page }) => {
  await signIn(page, E2E_EMAIL, "/admin", true);
  await page.context().storageState({ path: "tests/e2e/.auth/admin.json" });
});

// La segunda identidad: un miembro sin permisos, para la suite de Mi OE.
setup("entra como miembro de pruebas", async ({ page }) => {
  await signIn(page, E2E_MEMBER_EMAIL, "/app", false);
  await page.context().storageState({ path: "tests/e2e/.auth/member.json" });
});
