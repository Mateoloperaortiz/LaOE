import type { Actor } from "@/modules/identity";
export function mobileActorFixture(personId: string, overrides: Partial<Actor> = {}): Actor {
  return {
    personId,
    sessionId: "sesion-movil-sintetica",
    name: "Persona de prueba",
    firstName: "Persona",
    email: "prueba.movil@example.org",
    membershipStatus: "ACTIVE",
    access: "MEMBER",
    permissions: [],
    otpVerifiedAt: new Date(),
    sessionLastSeenAt: new Date(),
    sessionRemembered: false,
    isAdmin: false,
    ...overrides,
  };
}
