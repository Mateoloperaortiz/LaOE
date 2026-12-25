import type { CommitteeResult, Notice, PersonPermanence } from "@/modules/permanence";

// Sólo afecta la presentación. Un semestre cerrado siempre muestra el resultado congelado.
export function hasProjection(
  result: Pick<PersonPermanence, "general">,
  item: Pick<CommitteeResult, "criteria">,
  closed: boolean,
) {
  return closed || (result.general.length > 0 && item.criteria.length > 0);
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
    return item && hasProjection(view.result, item, !view.live);
  });
}
