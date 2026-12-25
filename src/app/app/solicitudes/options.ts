import type { RequestKind } from "@/modules/crm";
import { EXCUSE_CAUSES, excuseDeadline, listRequestsByPerson } from "@/modules/crm";
import {
  canRequestExcuse,
  listCheckInsForPerson,
  listOccasionsForTerm,
} from "@/modules/participation";
import { getMembershipRef, getMyMembership, listCommitteesForSelection } from "@/modules/people";
import { getPrivacyPolicyState } from "@/modules/system";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";

export async function requestOptions(personId: string, selected?: RequestKind) {
  const [requests, membership, mine, committees, policy, term] = await Promise.all([
    listRequestsByPerson(personId),
    getMembershipRef(personId),
    getMyMembership(personId),
    listCommitteesForSelection(),
    getPrivacyPolicyState(),
    getCurrentTerm(),
  ]);
  // Ocasiones que todavía se pueden excusar (ADR-060 regla 5): del término, no canceladas, sin
  // asistencia ni excusa registrada, hasta 45 días adelante. Fuera del plazo se puede pedir revisión.
  const now = new Date();
  const horizon = new Date(now.getTime() + 45 * 86_400_000);
  const [termOccasions, myCheckIns] =
    selected === "EXCUSE" && term
      ? await Promise.all([
          listOccasionsForTerm(term.id, ["OPEN", "CLOSED"]),
          listCheckInsForPerson(personId),
        ])
      : [[], []];
  const covered = new Set(
    myCheckIns.filter((row) => !canRequestExcuse(row)).map((row) => row.occasionId),
  );
  const submittedExcuses = new Set(
    requests
      .filter(
        (row) => row.kind === "EXCUSE" && (row.status === "PENDING" || row.status === "APPROVED"),
      )
      .map((row) => row.occasionId),
  );
  const occasionOptions = termOccasions
    .filter(
      (row) => !covered.has(row.id) && !submittedExcuses.has(row.id) && row.startsAt <= horizon,
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((row) => {
      const deadline = excuseDeadline(row.startsAt);
      const late = deadline < now;
      const label = `${row.title} · ${formatDateTime(row.startsAt)}`;
      return {
        id: row.id,
        label,
        optionLabel: late ? `${t("T-2338")} · ${label}` : label,
        late,
        deadline: formatDateTime(deadline),
      };
    });
  const causeLabels = tLabels("T-2215", EXCUSE_CAUSES);
  const causeOptions = EXCUSE_CAUSES.map((code) => ({
    code,
    label: causeLabels[code] ?? code,
  }));
  return { requests, membership, mine, committees, policy, occasionOptions, causeOptions };
}
