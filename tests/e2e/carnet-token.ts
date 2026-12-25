import { expect, type Page } from "@playwright/test";

/** El token que lleva el QR del carnet abierto en la página. */
export async function carnetToken(page: Page): Promise<string> {
  const token = (await page.locator("figure[data-token]").getAttribute("data-token")) ?? "";
  expect(token).toMatch(/^oe1\./);
  return token;
}
