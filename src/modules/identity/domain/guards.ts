import { canParticipate } from "@/modules/people";
import type { Actor, ActorPermission } from "./actor";
import { ForbiddenError } from "./errors";
import { STEP_UP_WINDOW_MS } from "./pure";

// Guards puros (ADR-011, ADR-119). La capacidad del actor la comprueba quien recibe el request, con
// `requireAdminActor` o con un guard de `src/app/_authz`; el comando de dominio comprueba el
// alcance y no vuelve a llamar un guard, salvo `rotateCarnetTokenAs` para el carnet ajeno.

/** Los permisos guardados no habilitan operaciones mientras la persona está en licencia. */
export function hasPermission(
  actor: Actor,
  code: ActorPermission["code"],
  committeeId?: string,
): boolean {
  return (
    canParticipate(actor.membershipStatus) &&
    actor.permissions.some(
      (permission) =>
        permission.code === code &&
        (committeeId === undefined || permission.committeeId === committeeId),
    )
  );
}

/** Una concesión de ADMIN guardada no habilita operaciones mientras la persona está en licencia (ADR-082). */
export function operatesAsAdmin(actor: Actor): boolean {
  return canParticipate(actor.membershipStatus) && actor.isAdmin;
}

/** Junta o ADMIN (ADR-036): agregados sin nombres. */
export function operatesAsBoard(actor: Actor): boolean {
  return operatesAsAdmin(actor) || hasPermission(actor, "BOARD");
}

export function assertAdmin(actor: Actor): void {
  if (!operatesAsAdmin(actor)) {
    throw new ForbiddenError("Solo ADMIN");
  }
}

export function assertBoard(actor: Actor): void {
  if (!operatesAsBoard(actor)) {
    throw new ForbiddenError("Solo la junta");
  }
}

export function hasRecentStepUp(actor: Actor, now = new Date()): boolean {
  return now.getTime() - actor.otpVerifiedAt.getTime() < STEP_UP_WINDOW_MS;
}
