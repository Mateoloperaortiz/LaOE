import "server-only";
import { agendaItems } from "@/app/app/_ui/MemberAgenda";
import { findUpcomingEditionsForMembers } from "@/modules/events";
import { listMemberAgenda } from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";

/** Las actividades del semestre y los eventos que vienen, en un solo orden. */
export async function loadAgenda(now: Date) {
  const term = await getCurrentTerm();
  const [occasions, editions] = await Promise.all([
    term ? listMemberAgenda(term.id, now, 100) : [],
    findUpcomingEditionsForMembers(100, now),
  ]);
  return agendaItems(occasions, editions);
}
