import type { Actor } from "@/modules/identity";

/** Quien corre un comando, sin IP: basta cuando la prueba no mira de dónde vino el request. */
export const actor = (personId: string) => ({ personId, ip: null });

/** Un miembro activo con la sesión recién verificada. */
export function memberActor(personId: string, changes: Partial<Actor> = {}): Actor {
  return {
    personId,
    sessionId: "sesion-de-prueba",
    name: "Persona de prueba",
    firstName: "Persona",
    email: "persona.prueba@example.org",
    membershipStatus: "ACTIVE",
    access: "MEMBER",
    permissions: [],
    otpVerifiedAt: new Date(),
    sessionLastSeenAt: new Date(),
    sessionRemembered: false,
    isAdmin: false,
    ...changes,
  };
}

/** El mismo miembro con permiso de ADMIN. */
export function adminActor(personId: string, changes: Partial<Actor> = {}): Actor {
  return memberActor(personId, {
    permissions: [{ code: "ADMIN", committeeId: null }],
    isAdmin: true,
    ...changes,
  });
}
