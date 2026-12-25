import { vi } from "vitest";

// Una sesión de ADMIN para llamar una action: se simula de dónde sale la sesión y no el guard, así
// que `requireAdminActor` corre de verdad, con su regla de licencia. El mismo archivo enchufa los dos
// módulos: `vi.mock("next/headers", () => import("../helpers/admin-session"))` y
// `vi.mock("@/modules/identity/domain/session", …)`.

export const ADMIN_SESSION = {
  personId: "admin-sintetico",
  membershipStatus: "ACTIVE",
  isAdmin: true,
  permissions: [{ code: "ADMIN", committeeId: null }],
};

/** La IP que se audita: la que pone el proxy de la casa, no la que dice traer el request. */
export const IP = "203.0.113.7";

/** `next/headers`: un request con la cookie de la sesión y esa IP. */
export const cookies = async () => ({ get: () => ({ value: "token-sintetico" }) });
export const headers = async () =>
  new Headers({ "x-real-ip": IP, "x-forwarded-for": "198.51.100.9, 10.0.0.1" });

/** `identity/domain/session`: cada prueba dice de quién es la sesión con `resolveActor`. */
export const resolveActor = vi.fn();
export const findSessionByToken = vi.fn().mockResolvedValue(null);
export const touchSession = vi.fn();
