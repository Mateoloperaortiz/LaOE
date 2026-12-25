import type { CommitteeResult, Notice, PersonPermanence } from "@/modules/permanence";

function hasBothTables(
  result: Pick<PersonPermanence, "general">,
  item: Pick<CommitteeResult, "criteria">,
) {
  return result.general.length > 0 && item.criteria.length > 0;
}

// Sólo afecta la presentación. Un semestre cerrado siempre muestra el resultado congelado.
export function hasProjection(
  result: Pick<PersonPermanence, "general">,
  item: Pick<CommitteeResult, "criteria">,
  closed: boolean,
) {
  return closed || hasBothTables(result, item);
}

export function visibleNotices(view: {
  live: boolean;
  notices: Notice[];
  result: Pick<PersonPermanence, "general"> & {
    results: Pick<CommitteeResult, "committeeId" | "criteria">[];
  };
}) {
  if (!view.live) return view.notices;
  return view.notices.filter((notice) => {
    if (!["MID_TERM", "CLOSING_WARNING", "NO_ALCANZA"].includes(notice.kind)) return true;
    const item = view.result.results.find((row) => row.committeeId === notice.committeeId);
    return item && hasBothTables(view.result, item);
  });
}
