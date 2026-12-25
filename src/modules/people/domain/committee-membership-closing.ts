import { and, eq } from "drizzle-orm";
import type { CommandContext } from "@/db/tx";
import { committeeMembership, committeeRepresentative } from "../schema";
import { type CommitteeMembershipRef, endRoles } from "./committee-role-assignments";

// Todo lo que cierra una pertenencia a un comité pasa por acá (ADR-118): sella `leftAt`, cierra los
// cargos vivos y retira la representación ante la Asamblea Directiva. No recalcula las asambleas ya
// cerradas.

export async function closeCommitteeMembership(
  ctx: CommandContext,
  row: CommitteeMembershipRef,
  now: Date,
): Promise<void> {
  await ctx.tx
    .update(committeeMembership)
    .set({ leftAt: now })
    .where(eq(committeeMembership.id, row.id));
  await endRoles(ctx.tx, row.id, now);
  await ctx.audit({
    action: "committee-membership.closed",
    entityType: "person",
    entityId: row.personId,
    after: { termId: row.termId, committeeId: row.committeeId, effectiveAt: now.toISOString() },
  });
  const removed = await ctx.tx
    .delete(committeeRepresentative)
    .where(
      and(
        eq(committeeRepresentative.committeeId, row.committeeId),
        eq(committeeRepresentative.termId, row.termId),
        eq(committeeRepresentative.personId, row.personId),
      ),
    )
    .returning({ role: committeeRepresentative.role });
  for (const { role } of removed) {
    // Misma acción que un nombramiento: el historial del rol se lee de corrido.
    await ctx.audit({
      action: "committee-representative.set",
      entityType: "committee",
      entityId: row.committeeId,
      before: { termId: row.termId, role, personId: row.personId },
      after: { termId: row.termId, role, personId: null, cause: "membership-closed" },
    });
  }
}
