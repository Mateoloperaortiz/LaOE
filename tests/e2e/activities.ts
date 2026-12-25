import { expect, type Page } from "@playwright/test";
import { t, tList } from "@/shared/copy";

/** ADMIN crea una actividad general desde Ocasiones y la abre. */
export async function openActivity(page: Page, title: string, startsAt: string): Promise<void> {
  await page.goto("/admin/ocasiones");
  await page.getByRole("link", { name: t("T-251") }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel(tList("T-563")[0]).fill(title);
  await panel.getByLabel(tList("T-563")[7]).fill(startsAt);
  await panel.getByLabel(tList("T-563")[6]).fill("Bloque 29");
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(title) });
  await row.getByRole("button", { name: tList("T-569")[0], exact: true }).click();
  await expect(row.getByText(tList("T-568")[1])).toBeVisible();
}
