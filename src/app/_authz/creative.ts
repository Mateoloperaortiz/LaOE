import "server-only";
import { cache } from "react";
import { getMemberAnnouncement } from "@/modules/content";
import type { Actor } from "@/modules/identity";
import { listCommitteeIdsForPersonInTerm } from "@/modules/people";
import { adminAreaRoles } from "./admin-area";
import { decidesAs } from "./seats";

export const creativeAccess = cache(async (actor: Actor) => {
  const roles = await adminAreaRoles(actor);
  return {
    ...(actor.access === "MEMBER" ? { personId: actor.personId } : {}),
    all: roles.isAdmin || decidesAs(roles, "VP_COMMUNICATIONS"),
    committees: roles.committees
      .filter((row) => row.capabilities.includes("BOARD"))
      .map((row) => row.committee.id),
    readableCommittees:
      actor.access === "MEMBER" && roles.currentTermId
        ? await listCommitteeIdsForPersonInTerm(actor.personId, roles.currentTermId)
        : [],
  };
});

export async function canReadCreativeBoard(actor: Actor, committeeId: string) {
  const access = await creativeAccess(actor);
  return (
    access.all ||
    access.committees.includes(committeeId) ||
    access.readableCommittees.includes(committeeId)
  );
}

/** Un anuncio de miembros o de comité; el que lleva una pieza solo lo lee quien puede ver ese tablero. */
export async function readAnnouncement(actor: Actor | null, id: string) {
  const row = await getMemberAnnouncement(id);
  if (!row?.creativeApprovalId) return row;
  return actor && row.committeeId && (await canReadCreativeBoard(actor, row.committeeId))
    ? row
    : null;
}
