import type { CommitteeArea } from "@/modules/people";

/** Un área de la vista del comité, con el panel (`accion`) y los avisos que lleve la URL. */
export function areaHref(
  slug: string,
  area: CommitteeArea,
  extra: Record<string, string> = {},
): string {
  return `/admin/comites/${slug}?${new URLSearchParams({ area, ...extra })}`;
}
