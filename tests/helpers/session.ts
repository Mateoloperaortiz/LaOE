import { vi } from "vitest";
import type { Actor } from "@/modules/identity";

/**
 * De quién es la sesión con que se monta una pantalla: la prueba la pone antes de pedirla. La pantalla
 * se carga con `await import(…)`, después de este archivo, para que reciba este `identity`.
 */
export const session: { actor: Actor | null } = { actor: null };

vi.mock("@/modules/identity", async (importOriginal) => {
  const signedIn = async () => session.actor;
  return {
    ...(await importOriginal<typeof import("@/modules/identity")>()),
    requireActor: signedIn,
    requireAdminActor: signedIn,
    requireSignedIn: signedIn,
  };
});
