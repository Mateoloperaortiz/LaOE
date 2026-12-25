import type { Page } from "@playwright/test";
import { deferred } from "../helpers/locks";

/** Retiene los POST a esa ruta: `started` avisa que salió el primero y `release` los deja seguir. */
export async function holdPost(page: Page, pattern: string) {
  const started = deferred<void>();
  const held = deferred<void>();
  await page.route(pattern, async (route) => {
    if (route.request().method() === "POST") {
      started.resolve();
      await held.promise;
    }
    await route.continue();
  });
  return { started: started.promise, release: held.resolve };
}
