import { expect, type Page } from "@playwright/test";

/** Los píxeles que la página se sale a lo ancho: con más de cero aparece scroll horizontal. */
export const pageOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export async function expectNoOverflow(page: Page, message?: string): Promise<void> {
  expect(await pageOverflow(page), message).toBe(0);
}
