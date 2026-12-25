import { canReadCreativeBoard } from "@/app/_authz/creative";
import { single } from "@/app/_lib/search";
import { listCreativeApprovals } from "@/modules/comms";
import { listCommitteeAnnouncements } from "@/modules/content";
import { listMarketingDirectors } from "@/modules/people";
import type { AreaProps } from "./area-props";
import { CommunicationView } from "./CommunicationView";

/** Carga los datos del área; el componente que los pinta se prueba sin base. */
export async function CommunicationArea({ access, term, search }: AreaProps) {
  const { committee } = access.roster;
  const canManageBoard = access.capabilities.has("BOARD");
  const [announcements, directors, pieces] = await Promise.all([
    listCommitteeAnnouncements(
      committee.id,
      12,
      canManageBoard || (await canReadCreativeBoard(access.actor, committee.id)),
    ),
    term && canManageBoard ? listMarketingDirectors(committee.id, term.id) : [],
    canManageBoard ? listCreativeApprovals({ committeeId: committee.id }) : [],
  ]);
  return (
    <CommunicationView
      slug={committee.slug}
      base={`/admin/comites/${committee.slug}`}
      committee={committee}
      announcements={announcements}
      directors={directors}
      pieces={pieces}
      canManageBoard={canManageBoard}
      canEditProfile={access.capabilities.has("PROFILE")}
      action={single(search.accion)}
      error={single(search.error)}
    />
  );
}
