import { COMMITTEE_AREA_KEYS, type CommitteeArea } from "@/modules/people";
import { AdminSectionSelect } from "@/shared/admin-kit/AdminSectionSelect";
import { t, tLabels } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { areaHref } from "./href";

export function areaLabel(area: CommitteeArea): string {
  return tLabels("T-2174", COMMITTEE_AREA_KEYS)[area] ?? area;
}

/** Una pestaña por área donde el actor tiene alguna capacidad (ADR-058); en pantallas angostas, un selector. */
export function Areas({
  slug,
  active,
  areas,
}: {
  slug: string;
  active: CommitteeArea;
  areas: CommitteeArea[];
}) {
  return (
    <nav aria-label={t("T-1502")} className="min-w-0">
      <AdminSectionSelect
        label={t("T-1502")}
        value={active}
        options={areas.map((area) => ({
          value: area,
          label: areaLabel(area),
          href: areaHref(slug, area),
        }))}
      />
      <ul className="hidden list-none flex-wrap gap-1 border-b border-borde p-0 md:flex">
        {areas.map((area) => (
          <li key={area}>
            <Link
              href={areaHref(slug, area)}
              aria-current={area === active ? "page" : undefined}
              className={`inline-block whitespace-nowrap rounded-t-xl px-3 py-2 text-sm font-semibold ${
                area === active ? "bg-oe-navy text-oe-paper" : "text-titulo hover:bg-fondo-suave"
              }`}
            >
              {areaLabel(area)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
