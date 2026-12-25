import "server-only";
import { canRegisterByHand } from "@/app/_lib/manual-check-in";
import { listExcuseStates } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  type CheckInStatus,
  listCheckIns,
  listOccasionScores,
  type OccasionListRow,
} from "@/modules/participation";
import {
  getPeopleByIds,
  listAllCommittees,
  listTermCommitteeMembers,
  personNameOf,
  searchMembersByName,
} from "@/modules/people";
import { groupBy } from "@/shared/lib/group-by";

/** La consola de una ocasión: cada registro con su persona, sus comités vigentes y su excusa. */
export async function loadOccasionConsole(
  occasion: Pick<OccasionListRow, "id" | "termId">,
  { q, status }: { q: string; status: CheckInStatus | undefined },
) {
  const [checkIns, roster, committees, scores, results, excuses] = await Promise.all([
    listCheckIns(occasion.id, status && [status]),
    listTermCommitteeMembers(occasion.termId),
    listAllCommittees(),
    listOccasionScores(occasion.id),
    q ? searchMembersByName(q) : [],
    listExcuseStates({ occasionId: occasion.id }),
  ]);
  const people = await getPeopleByIds(checkIns.map((item) => item.personId));
  const excuseStates = new Map(excuses.map((item) => [item.personId, item.status]));
  const committeeNames = new Map(committees.map((item) => [item.id, item.name]));
  const committeesOf = groupBy(
    roster.filter((member) => !member.leftAt),
    (member) => member.personId,
    (member) => committeeNames.get(member.committeeId) ?? "",
  );
  return {
    people,
    committeeNames,
    scores,
    results,
    entries: checkIns.map((checkIn) => ({
      checkIn,
      name: personNameOf(people, checkIn.personId),
      committees: committeesOf.get(checkIn.personId) ?? [],
      excuse: excuseStates.get(checkIn.personId),
    })),
    pending: checkIns.filter((item) => item.status === "PENDING"),
  };
}

export type OccasionConsole = Awaited<ReturnType<typeof loadOccasionConsole>>;

/** El modo anfitrión: los pendientes, para quien los decide (ADR-168), y los últimos registrados. */
export async function loadHostMode(actor: Actor, occasion: OccasionListRow, q: string) {
  const canRegister = canRegisterByHand(actor, occasion);
  const [results, recent, pending] = await Promise.all([
    q && canRegister ? searchMembersByName(q) : [],
    listCheckIns(occasion.id, ["APPROVED"]),
    actor.isAdmin ? listCheckIns(occasion.id, ["PENDING"]) : [],
  ]);
  const latest = recent.slice(0, 10);
  const people = await getPeopleByIds([...latest, ...pending].map((item) => item.personId));
  return { canRegister, results, latest, pending, people };
}
