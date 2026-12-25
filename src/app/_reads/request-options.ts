import type { RequestKind } from "@/modules/crm";
import { EXCUSE_CAUSES, excuseDeadline, listRequestsByPerson } from "@/modules/crm";
import {
  canRequestExcuse,
  listCheckInsForPerson,
  listOccasionsForTerm,
} from "@/modules/participation";
import {
  getCurrentCommittees,
  getMembershipRef,
  listCommitteesForSelection,
} from "@/modules/people";
import { getPrivacyPolicyState } from "@/modules/system";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DAY_MS } from "@/shared/lib/dates-pure";

export async function requestOptions(personId: string, selected?: RequestKind) {
  const [requests, membership, mine, committees, policy, term] = await Promise.all([
    listRequestsByPerson(personId),
    getMembershipRef(personId),
    getCurrentCommittees(personId),
    listCommitteesForSelection(),
    getPrivacyPolicyState(),
    getCurrentTerm(),
  ]);
  // Ocasiones que todavía se pueden excusar (ADR-060): del término, no canceladas, sin asistencia
  // ni excusa registrada, hasta 45 días adelante. Fuera del plazo se puede pedir revisión.
  const now = new Date();
  const horizon = new Date(now.getTime() + 45 * DAY_MS);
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
  const current = mine.committees.map((row) => ({ id: row.committeeId, name: row.committeeName }));
  return {
    requests,
    isActive: membership?.status === "ACTIVE",
    /** Se puede tener más de una excusa en revisión; de los demás trámites, uno a la vez. */
    pending: new Set(
      requests
        .filter((row) => row.status === "PENDING" && row.kind !== "EXCUSE")
        .map((row) => row.kind),
    ),
    committees: {
      current,
      other: committees
        .filter(({ id }) => !current.some((item) => item.id === id))
        .map(({ id, name }) => ({ id, name })),
    },
    policy,
    occasionOptions,
    causeOptions,
  };
}

export type RequestOptions = Awaited<ReturnType<typeof requestOptions>>;
