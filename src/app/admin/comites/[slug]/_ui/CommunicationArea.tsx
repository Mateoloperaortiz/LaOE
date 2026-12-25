import { canReadCreativeBoard } from "@/app/_authz/creative";
import { single } from "@/app/_lib/search";
import { listCreativeApprovals } from "@/modules/comms";
import { listCommitteeAnnouncements } from "@/modules/content";
import { listMarketingDirectors } from "@/modules/people";
import type { AreaProps } from "./area-props";
import { Comunicacion } from "./Comunicacion";

/** Carga lo del área Comunicación; `Comunicacion` lo pinta. */
export async function CommunicationArea({ access, term, search }: AreaProps) {
  const { committee } = access.roster;
  const canBoard = access.capabilities.has("BOARD");
  const [announcements, directors, pieces] = await Promise.all([
    listCommitteeAnnouncements(
      committee.id,
      12,
      canBoard || (await canReadCreativeBoard(access.actor, committee.id)),
    ),
    term && canBoard ? listMarketingDirectors(committee.id, term.id) : [],
    canBoard ? listCreativeApprovals({ committeeId: committee.id }) : [],
  ]);
  return (
    <Comunicacion
      slug={committee.slug}
      base={`/admin/comites/${committee.slug}`}
      committee={committee}
      announcements={announcements}
      directors={directors}
      pieces={pieces}
      canBoard={canBoard}
      canProfile={access.capabilities.has("PROFILE")}
      accion={single(search.accion)}
      error={single(search.error)}
    />
  );
}
