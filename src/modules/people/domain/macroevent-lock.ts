import { advisoryLock } from "@/db/locks";
import type { Executor } from "@/db/tx";

/** Las altas, retiros, constancias y cortes ven una sola mesa por evento (ADR-157). */
export async function lockMacroeventGovernance(exec: Executor, eventId: string) {
  await advisoryLock(exec, `macroevent-governance:${eventId}`);
}
