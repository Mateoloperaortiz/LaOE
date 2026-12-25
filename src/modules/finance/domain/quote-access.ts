import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import {
  currentSeatAuthority,
  listAllCommittees,
  listMyCommitteeCapabilities,
} from "@/modules/people";
import { hasWorkCommitteeMembership } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { financeCompanion } from "../schema";

// El servidor compone solo los permisos técnicos de identity. Los cargos y el CAF se vuelven
// a leer dentro de la transacción. ADMIN no tiene de por sí ninguna de las dos revisiones.
export type QuoteGrants = { isAdmin: boolean; ledCommitteeIds: string[] };

export async function reviewerAccess(personId: string | null, exec: Executor) {
  if (!personId) throw new DomainError(t("T-032"));
  const term = await getCurrentTerm(new Date(), exec);
  const vp = !!term && !!(await currentSeatAuthority(personId, "VP_FINANCE", exec));
  const caf = !!term && (await hasWorkCommitteeMembership(personId, term.id, "CAF", exec));
  return { personId, term, vp, caf };
}

export async function quoteAccess(
  personId: string | null,
  grants: QuoteGrants,
  exec: Executor = getDb(),
) {
  const access = await reviewerAccess(personId, exec);
  const { term, caf, vp } = access;
  const directed = term ? await listMyCommitteeCapabilities(access.personId, term.id, exec) : [];
  const financeIds = new Set([
    ...grants.ledCommitteeIds,
    ...directed
      .filter((row) => row.capabilities.includes("FINANCE"))
      .map((row) => row.committee.id),
  ]);
  const assignments =
    term && caf
      ? await exec
          .select({ id: financeCompanion.committeeId })
          .from(financeCompanion)
          .where(
            and(
              eq(financeCompanion.termId, term.id),
              eq(financeCompanion.personId, access.personId),
            ),
          )
      : [];
  const reviewRoleIn = (committeeId: string) => {
    if (vp) return "VP_FINANCE" as const;
    return assignments.some((row) => row.id === committeeId) ? ("CAF" as const) : null;
  };
  const committees = (await listAllCommittees(exec))
    .filter((row) => row.status !== "INACTIVE")
    .map(({ id, name, slug }) => ({
      id,
      name,
      slug,
      canSubmit: grants.isAdmin || financeIds.has(id),
      reviewRole: reviewRoleIn(id),
    }))
    .filter((row) => row.canSubmit || row.reviewRole);
  return { ...access, committees, allowed: vp || caf || grants.isAdmin || committees.length > 0 };
}

export type QuoteAccess = Awaited<ReturnType<typeof quoteAccess>>;
