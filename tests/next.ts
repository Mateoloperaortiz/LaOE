import { vi } from "vitest";

// Una pantalla o una action se llaman como funciones, sin servidor: lo que piden de Next sale de
// `helpers/next`. La prueba que necesita otra cosa la reemplaza con su propio `vi.mock`.
vi.mock("next/font/local", () => import("./helpers/next"));
vi.mock("next/headers", () => import("./helpers/next"));
vi.mock("next/cache", () => import("./helpers/next"));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  ...(await import("./helpers/next")),
}));
