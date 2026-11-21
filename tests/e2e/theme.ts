import { expect, type Page } from "@playwright/test";
import { tList } from "@/shared/copy";

const [toDark, toLight] = tList("T-034");

/** Cambia el tema con el botón real para que la página suspenda transiciones y asiente el color. */
export async function switchTheme(page: Page, target: "light" | "dark"): Promise<void> {
  const current = await page.evaluate(() => {
    const explicit = document.documentElement.getAttribute("data-theme");
    if (explicit === "dark" || explicit === "light") return explicit;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  if (current === target) {
    await page.evaluate((value) => {
      document.documentElement.setAttribute("data-theme", value);
    }, target);
    return;
  }
  const label = target === "dark" ? toDark : toLight;
  await page.getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", target);
  expect(
    await page.evaluate(() => document.documentElement.hasAttribute("data-theme-changing")),
  ).toBe(false);
}
