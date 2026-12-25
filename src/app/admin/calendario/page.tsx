import type { Metadata } from "next";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { single } from "@/app/_lib/search";
import {
  CALENDAR_LAYERS,
  type CalendarView,
  overlappingIds,
  parseDayKey,
  parseLayers,
  visibleDays,
} from "@/app/admin/_kit/calendar-grid";
import { dayKeyFor } from "@/modules/participation";
import { tList } from "@/shared/copy";
import { civilNoon } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DayCell } from "./_ui/DayCell";
import { loadItems } from "./_ui/items";
import { CalendarNav, type HrefFor, LayersForm } from "./_ui/Toolbar";

// El Calendario de la Operación (ADR-169): semana o mes, con capas por tipo que viajan en la
// dirección. La capa «Junta» la ven ADMIN y la junta, y lo que cae a la misma hora se marca como
// cruce (ADR-197).

export const metadata: Metadata = { title: tList("T-4918")[0] };

const MAX_PER_DAY = 3;

/** «noviembre de 2026» en la vista de mes; «3 de noviembre – 9 de noviembre» en la de semana. */
function rangeLabel(view: CalendarView, anchor: string, first: string, last: string): string {
  const format = new Intl.DateTimeFormat("es-CO", {
    timeZone: "UTC",
    ...(view === "mes" ? { month: "long", year: "numeric" } : { day: "numeric", month: "long" }),
  });
  const label = (day: string) => format.format(civilNoon(day));
  return view === "mes" ? label(anchor) : `${label(first)} – ${label(last)}`;
}

export default async function CalendarioPage({ searchParams }: PageProps<"/admin/calendario">) {
  const roles = await requireAdminAreaRoles("/admin/calendario");
  const search = await searchParams;
  const view: CalendarView = single(search.vista) === "mes" ? "mes" : "semana";
  const today = dayKeyFor(new Date());
  const anchor = parseDayKey(single(search.fecha)) ?? today;
  const seesBoard = roles.isAdmin || roles.isBoard || roles.boardSeats.length > 0;
  const offered = CALENDAR_LAYERS.filter((layer) => layer !== "BOARD" || seesBoard);
  const layers = parseLayers(search.capas).filter((layer) => offered.includes(layer));
  const days = visibleDays(view, anchor);
  const first = days[0] ?? anchor;
  const last = days.at(-1) ?? anchor;
  const items = await loadItems(roles, layers, days, { first, last });
  const clashes = overlappingIds(
    items.flatMap((item) => (item.span ? [{ id: item.id, ...item.span }] : [])),
  );
  const hrefFor: HrefFor = (params) => {
    const query = new URLSearchParams({
      vista: view,
      fecha: anchor,
      ...(layers.length < offered.length ? { capas: layers.join(",") } : {}),
      ...params,
    });
    return `/admin/calendario?${query}`;
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="admin-page-header flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{tList("T-4918")[0]}</h1>
          <p className="text-secundario text-tinta-secundaria">
            {rangeLabel(view, anchor, first, last)}
          </p>
          {clashes.size > 0 ? (
            <p className="text-secundario font-semibold">
              {tList("T-5122")[1].replace("{n}", String(clashes.size))}
            </p>
          ) : null}
          {roles.boardSeats.length > 0 ? (
            <p className="text-secundario">
              <Link href="/admin/calendario/junta">{tList("T-5115")[0]}</Link>
            </p>
          ) : null}
        </div>
        <CalendarNav view={view} anchor={anchor} today={today} hrefFor={hrefFor} />
      </header>
      <LayersForm view={view} anchor={anchor} offered={offered} layers={layers} />
      <div className="admin-calendar" data-vista={view}>
        {tList("T-4920").map((label) => (
          <div key={label} className="admin-calendar-weekday" aria-hidden="true">
            {label}
          </div>
        ))}
        {days.map((day) => (
          <DayCell
            key={day}
            day={day}
            items={items.filter((item) => item.days.includes(day))}
            clashes={clashes}
            limit={view === "mes" ? MAX_PER_DAY : undefined}
            weekHref={hrefFor({ vista: "semana", fecha: day })}
            isToday={day === today}
            isOutside={view === "mes" && day.slice(0, 7) !== anchor.slice(0, 7)}
          />
        ))}
      </div>
    </div>
  );
}
