import type { CommitteeArea } from "@/modules/people";

/** `extra` lleva el panel (`accion`) y los avisos de la URL. */
export function areaHref(
  slug: string,
  area: CommitteeArea,
  extra: Record<string, string> = {},
): string {
  return `/admin/comites/${slug}?${new URLSearchParams({ area, ...extra })}`;
}
