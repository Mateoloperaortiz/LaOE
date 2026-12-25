import { expect, type Locator, type Page } from "@playwright/test";
import { t, tList } from "@/shared/copy";

export async function addFormField(
  page: Page,
  field: { key: string; label: string; type: string; required?: boolean; options?: string },
): Promise<void> {
  await page.getByRole("link", { name: t("T-922") }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel(tList("T-923")[0]).fill(field.key);
  await panel.getByLabel(tList("T-923")[1]).fill(field.label);
  await panel.getByLabel(tList("T-923")[2]).selectOption(field.type);
  if (field.required) await panel.getByLabel(tList("T-923")[3]).check();
  if (field.options) await panel.getByLabel(tList("T-923")[5]).fill(field.options);
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(tList("T-933")[0])).toBeVisible();
}

export const selectedFilename = (field: Locator) =>
  field.evaluate((input: HTMLInputElement) => input.files?.[0]?.name);
