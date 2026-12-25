import type { Page } from "@playwright/test";

/**
 * Espera a que React tome el nodo. Lo que se pulsa antes de la hidratación se pierde, y la marca
 * que React le deja al nodo es la única señal de que ya pasó.
 */
export async function waitForHydration(page: Page, selector: string): Promise<void> {
  await page.waitForFunction((target) => {
    const node = document.querySelector(target);
    return node !== null && Object.keys(node).some((key) => key.startsWith("__reactProps$"));
  }, selector);
}
