import { addMonths } from "@/shared/lib/dates-pure";
import type { committee } from "../schema";

type Lifecycle = Pick<
  typeof committee.$inferSelect,
  "status" | "trialStartsOn" | "trialEndsOn" | "deactivatedOn"
>;

/** Vuelve un comité desactivado: a prueba, y dos meses o más después de la desactivación (art. 26). */
function canReactivate(next: Lifecycle, deactivatedOn: string | null, today: string): boolean {
  return (
    next.status === "ON_TRIAL" &&
    !!deactivatedOn &&
    !!next.trialStartsOn &&
    next.trialStartsOn >= addMonths(deactivatedOn, 2) &&
    next.trialStartsOn <= today
  );
}

/** La prueba dura de seis a doce meses, no cambia de inicio y pide motivo si pasa de los seis (art. 25). */
function trialError(
  { trialStartsOn, trialEndsOn }: Lifecycle,
  previous: Lifecycle | null,
  reason: string,
): "T-2327" | "T-2328" | null {
  const restarted = previous?.status === "ON_TRIAL" && trialStartsOn !== previous.trialStartsOn;
  if (!trialStartsOn || !trialEndsOn || restarted) {
    return "T-2327";
  }
  const shortest = addMonths(trialStartsOn, 6);
  if (trialEndsOn < shortest || trialEndsOn > addMonths(trialStartsOn, 12)) {
    return "T-2327";
  }
  const extended = trialEndsOn > shortest && trialEndsOn !== previous?.trialEndsOn;
  return extended && reason.trim().length < 2 ? "T-2328" : null;
}

/** Plazos del Reglamento, arts. 25–26. La junta decide; el registro respeta sus límites. */
export function committeeLifecycleError(
  next: Lifecycle,
  previous: Lifecycle | null,
  reason: string,
  today: string,
): "T-2325" | "T-2326" | "T-2327" | "T-2328" | null {
  if (next.status === "INACTIVE") {
    return !next.deactivatedOn || next.deactivatedOn > today ? "T-2325" : null;
  }
  if (previous?.status === "INACTIVE" && !canReactivate(next, previous.deactivatedOn, today)) {
    return "T-2326";
  }
  if (next.status === "ON_TRIAL") {
    return trialError(next, previous, reason);
  }
  const leavesTrialEarly =
    previous?.status === "ON_TRIAL" && (!previous.trialEndsOn || today < previous.trialEndsOn);
  return leavesTrialEarly ? "T-2327" : null;
}
