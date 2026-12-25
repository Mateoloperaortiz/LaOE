import type { membership } from "../schema";

export type MembershipStatus = (typeof membership.$inferSelect)["status"];

/** Quien participa y ejerce cargos: la membresía activa u honoraria. */
export const OPERATING_STATUSES: readonly MembershipStatus[] = ["ACTIVE", "HONORARY"];

/** Entrar en Mi OE no habilita la participación ni la emisión de credenciales. */
export function canParticipate(status: MembershipStatus | null | undefined): boolean {
  return status != null && OPERATING_STATUSES.includes(status);
}

/** Con qué entra una persona: como miembro, como egresado (ADR-184) o no entra. */
export type SignInAccess = "MEMBER" | "ALUMNI";

/** Los estados con ingreso de miembro: la licencia conserva la consulta de Mi OE y la autogestión. */
export const SIGN_IN_STATUSES: readonly MembershipStatus[] = ["ACTIVE", "ON_LEAVE", "HONORARY"];

/** Quién entra: un miembro activo, en licencia u honorario; o quien salió por grado y no fue anonimizado. */
export function signInAccess(state: {
  status: MembershipStatus;
  endReason: string | null;
  anonymizedAt: Date | null;
}): SignInAccess | null {
  if (SIGN_IN_STATUSES.includes(state.status)) return "MEMBER";
  if (state.status === "INACTIVE" && state.endReason === "GRADUATION" && !state.anonymizedAt) {
    return "ALUMNI";
  }
  return null;
}
