import { expect, type Page } from "@playwright/test";

/** Marca el documento abierto: una recarga completa la borra y una navegación del cliente no. */
export async function markDocument(page: Page): Promise<string> {
  const marker = crypto.randomUUID();
  await page.evaluate((value) => Reflect.set(window, "__e2eDocument", value), marker);
  return marker;
}

export async function expectSameDocument(page: Page, marker: string): Promise<void> {
  expect(await page.evaluate(() => Reflect.get(window, "__e2eDocument"))).toBe(marker);
}
