import { vi } from "vitest";
import { session as current, getActor } from "./current-actor";

// Monta una pantalla con la sesión de `session` sin pasar por las guardas de `identity`. La pantalla se
// carga con `await import(…)`, después de este archivo, para que reciba este módulo.
export const session = current;

vi.mock("@/modules/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/identity")>()),
  requireActor: getActor,
  requireAdminActor: getActor,
  requireSignedIn: getActor,
}));
