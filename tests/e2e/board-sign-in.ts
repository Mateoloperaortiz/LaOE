import { type Browser, expect } from "@playwright/test";
import { t } from "@/shared/copy";
import type { prepareBoardScenarios } from "../review/board-scenarios";

type Scenarios = Awaited<ReturnType<typeof prepareBoardScenarios>>;

export async function signIn(
  browser: Browser,
  session: Scenarios,
  role: Scenarios["accounts"][number]["key"],
  destination: string,
) {
  const account = session.accounts.find((row) => row.key === role);
  if (!account) throw new Error(`Falta la cuenta de ensayo ${role}`);
  const page = await (
    await browser.newContext({ storageState: { cookies: [], origins: [] } })
  ).newPage();
  await page.goto(`/ingresar?next=${encodeURIComponent(destination)}`);
  await page.getByLabel(t("T-042")).fill(account.email);
  await page.getByLabel(t("T-2094"), { exact: true }).fill(account.password);
  await page.getByRole("button", { name: t("T-2095"), exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === new URL(destination, url).pathname);
  return page;
}
