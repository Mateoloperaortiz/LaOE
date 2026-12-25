import "server-only";
import { canReadCreativeBoard } from "@/app/_authz/creative";
import { recognitionBadges } from "@/app/_lib/recognition-badges";
import { listCommitteeAnnouncements } from "@/modules/content";
import { listCommitteeRecognitions, listRecognitionsByPeople } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { listActiveGoals, listCommitteeApplause } from "@/modules/participation";
import { listCommitteeMates, listInternalRoster } from "@/modules/people";
import { dayKeyFor } from "@/shared/lib/dates-pure";

/** El comité interno: quiénes están este semestre con sus insignias, y lo último de su cartelera. */
export async function loadCommittee(actor: Actor, slug: string) {
  const roster = await listInternalRoster(slug);
  if (!roster) return null;
  const { committee, term, members } = roster;
  const [announcements, recognitions] = await Promise.all([
    listCommitteeAnnouncements(committee.id, 6, await canReadCreativeBoard(actor, committee.id)),
    term
      ? listRecognitionsByPeople(
          members.map((member) => member.personId),
          term.id,
        )
      : null,
  ]);
  return {
    committee,
    term,
    members,
    announcements,
    badgesOf: (personId: string) => recognitionBadges(recognitions?.get(personId)),
    /** El muro es de quienes están en el comité este semestre (ADR-176). */
    wall: members.some((member) => member.personId === actor.personId),
  };
}

/** El comité y el semestre de un muro, solo para quien está en ese comité este semestre. */
export async function findOwnWall(personId: string, slug: string) {
  const roster = await listInternalRoster(slug);
  if (!roster?.term || !roster.members.some((member) => member.personId === personId)) return null;
  return { committee: roster.committee, term: roster.term };
}

/** El muro del comité: a quién aplaudir, los aplausos, los reconocimientos y las metas del comité. */
export async function loadCommitteeWall(personId: string, slug: string) {
  const wall = await findOwnWall(personId, slug);
  if (!wall) return null;
  const { committee, term } = wall;
  const [applause, recognitions, goals, mates] = await Promise.all([
    listCommitteeApplause(committee.id, term.id),
    listCommitteeRecognitions(committee.id, term.id),
    listActiveGoals([committee.id], dayKeyFor(new Date())),
    listCommitteeMates(committee.id, term.id),
  ]);
  return {
    committee,
    applause,
    // Solo los ya publicados en la cartelera: esos ya son públicos.
    recognitions: recognitions.filter((item) => item.announcementId !== null),
    goals: goals.filter((goal) => goal.committeeId === committee.id),
    mates: mates.filter((mate) => mate.id !== personId),
  };
}
