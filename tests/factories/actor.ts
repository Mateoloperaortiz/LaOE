import type { Actor } from "@/modules/identity";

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
