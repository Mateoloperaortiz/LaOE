import "server-only";
import { listEventApprovals } from "@/modules/finance";
import {
  getAvailability,
  type getInventoryContext,
  listLoanApprovals,
  listReservations,
} from "@/modules/inventory";
import { getPersonRecord, listAllCommittees, listInternalRoster } from "@/modules/people";
import { utcToBogotaInput } from "@/shared/lib/dates";
import { inventoryRange } from "./range";
export type Reservation = Awaited<ReturnType<typeof listReservations>>[number];

export async function getMemberInventory(
  personId: string,
  context: Awaited<ReturnType<typeof getInventoryContext>>,
  desde?: string | null,
  hasta?: string | null,
) {
  const day = utcToBogotaInput(new Date(Date.now() + 86_400_000)).slice(0, 10);
  const startsAt = desde || `${day}T08:00`;
  const endsAt = hasta || `${day}T18:00`;
  const range = inventoryRange(startsAt, endsAt);
  const [items, reservations, who] = await Promise.all([
    range
      ? getAvailability({ startsAt: range.start.toISOString(), endsAt: range.end.toISOString() })
      : [],
    listReservations(personId),
    getPersonRecord(personId),
  ]);
  const grants = context.sources.filter((source) => source.granted && source.personId === personId);
  const committees = grants.some((source) => source.committeeId) ? await listAllCommittees() : [];
  // En un comité recoge quien reservó o alguien activo de su comité; en un macroevento, solo quien
  // reservó (ADR-150 regla 6).
  const sources = await Promise.all(
    grants.map(async (source) => {
      const committee = committees.find((entry) => entry.id === source.committeeId);
      const roster = committee ? await listInternalRoster(committee.slug) : null;
      const delegates = source.editionId
        ? []
        : (roster?.members ?? [])
            .filter((member) => member.status === "ACTIVE" && member.personId !== personId)
            .map((member) => ({ id: member.personId, name: member.fullName }));
      const approved = source.committeeId
        ? await listEventApprovals({ committeeId: source.committeeId, status: "APPROVED" })
        : [];
      return {
        value: `${source.kind}:${source.id}`,
        label: source.label,
        delegates,
        macro: !!source.editionId,
        events: approved.map(({ id, title, eventOn }) => ({ id, title, eventOn })),
      };
    }),
  );
  const ownApprovals = await listLoanApprovals({ requesterId: personId });
  const live = (row: Reservation) => row.status === "CONFIRMED" || row.status === "OUT";
  const inRange = range
    ? reservations.filter(
        (row) => live(row) && row.startsAt < range.end && row.endsAt > range.start,
      )
    : [];
  const mine = reservations.filter(
    (row) => live(row) && (row.requesterId === personId || row.collectorId === personId),
  );
  return {
    startsAt,
    endsAt,
    range,
    items,
    hasCard: !!who?.cardUid,
    sources,
    ownApprovals,
    inRange,
    mine,
  };
}
