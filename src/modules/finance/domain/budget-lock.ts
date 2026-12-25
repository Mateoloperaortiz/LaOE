import { and, eq } from "drizzle-orm";
import { requireRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { scopeId } from "@/shared/lib/scope-id";
import { committeeBudget } from "../schema";

/** Serializa todas las operaciones del presupuesto. En el área de comité, el alcance va en la consulta. */
export async function lockBudget(ctx: CommandContext, id: string, scope?: { committeeId: string }) {
  const committeeId = scope === undefined ? undefined : scopeId(scope, "committeeId");
  if (committeeId === null) throw new DomainError(t("T-032"));
  return requireRow(
    ctx.tx
      .select()
      .from(committeeBudget)
      .where(
        and(
          eq(committeeBudget.id, id),
          committeeId === undefined ? undefined : eq(committeeBudget.committeeId, committeeId),
        ),
      )
      .for("update"),
  );
}

/** El alcance es obligatorio: sin él, `lockBudget` tomaría el presupuesto de cualquier comité. */
export function lockCommitteeBudget(
  ctx: CommandContext,
  id: string,
  scope: { committeeId: string },
) {
  if (!scope) throw new DomainError(t("T-032"));
  return lockBudget(ctx, id, scope);
}
