import { tLabels } from "@/shared/copy";
import type { membership } from "../schema";

/** Los estados de una membresía, en el orden de sus etiquetas (T-381). */
export const MEMBERSHIP_STATUSES = [
  "ACTIVE",
  "ON_LEAVE",
  "HONORARY",
  "INACTIVE",
] as const satisfies readonly (typeof membership.$inferSelect)["status"][];
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export function membershipStatusLabel(status: MembershipStatus): string {
  return tLabels("T-381", MEMBERSHIP_STATUSES)[status] ?? status;
}

/** Quien participa y ejerce cargos: la membresía activa u honoraria. */
export const OPERATING_STATUSES: readonly MembershipStatus[] = ["ACTIVE", "HONORARY"];

/** Entrar en Mi OE no habilita la participación ni la emisión de credenciales. */
export function canParticipate(status: MembershipStatus | null | undefined): boolean {
  return status != null && OPERATING_STATUSES.includes(status);
}

interface MemberState {
  status: MembershipStatus;
  anonymizedAt: Date | null;
}

/** Sigue en la OE: tiene membresía sin terminar, aunque esté en licencia, y no fue anonimizada. */
export function belongsToday<S extends MemberState>(state: S | null): state is S {
  return state !== null && !state.anonymizedAt && state.status !== "INACTIVE";
}

/** Además de seguir en la OE, hoy participa: una licencia no alcanza. */
export function participatesToday<S extends MemberState>(state: S | null): state is S {
  return state !== null && !state.anonymizedAt && canParticipate(state.status);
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
