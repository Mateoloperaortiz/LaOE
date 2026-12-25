import { type APIResponse, expect, type Page } from "@playwright/test";

/** Registra un dispositivo ficticio para quien tiene la sesión de esa página. */
export async function subscribeDevice(page: Page, endpoint: string): Promise<APIResponse> {
  const saved = await page.request.post("/api/push/subscribe", {
    data: { endpoint, keys: { p256dh: "p".repeat(32), auth: "a".repeat(16) } },
  });
  expect(saved.status()).toBe(200);
  return saved;
}
