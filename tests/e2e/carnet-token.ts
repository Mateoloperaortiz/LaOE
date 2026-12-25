import { expect, type Page } from "@playwright/test";

export async function carnetToken(page: Page): Promise<string> {
  const token = (await page.locator("figure[data-token]").getAttribute("data-token")) ?? "";
  expect(token).toMatch(/^oe1\./);
  return token;
}
