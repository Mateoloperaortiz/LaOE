import type { Actor } from "@/modules/identity";

/** Quién tiene la sesión: la prueba lo pone antes de pedir la pantalla, la ruta o la action. */
export const session: { actor: Actor | null } = { actor: null };

/** @public `identity/current`: `vi.mock("@/modules/identity/current", () => import("../helpers/current-actor"))`. */
export const getActor = async () => session.actor;
