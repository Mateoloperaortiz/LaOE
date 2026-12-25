import {
  CALENDAR_LAYERS,
  type CalendarLayer,
  type CalendarView,
  shiftMonth,
} from "@/app/admin/_kit/calendar-grid";
import { tLabels, tList } from "@/shared/copy";
import { addDays } from "@/shared/lib/dates-pure";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";

export type HrefFor = (params: Record<string, string>) => string;

const STEP = "boton-secundario min-h-11 px-3 py-2 text-sm";

/** El paso entre semanas o meses, el de hoy y el cambio de vista. */
export function CalendarNav({
  view,
  anchor,
  today,
  hrefFor,
}: {
  view: CalendarView;
  anchor: string;
  today: string;
  hrefFor: HrefFor;
}) {
  const [title, week, month, now, previous, next] = tList("T-4918");
  const shift = (direction: 1 | -1) =>
    view === "semana" ? addDays(anchor, 7 * direction) : shiftMonth(anchor, direction);
  return (
    <nav aria-label={title} className="flex flex-wrap items-center gap-2">
      <Link href={`/app/coordinacion?fecha=${anchor}`} className={STEP}>
        {tList("T-5195")[0]}
      </Link>
      <Link href={hrefFor({ fecha: shift(-1) })} className={STEP}>
        {previous}
      </Link>
      <Link href={hrefFor({ fecha: today })} className={STEP}>
        {now}
      </Link>
      <Link href={hrefFor({ fecha: shift(1) })} className={STEP}>
        {next}
      </Link>
      <span className="admin-calendar-switch">
        <Link
          href={hrefFor({ vista: "semana" })}
          aria-current={view === "semana" ? "page" : undefined}
        >
          {week}
        </Link>
        <Link href={hrefFor({ vista: "mes" })} aria-current={view === "mes" ? "page" : undefined}>
          {month}
        </Link>
      </span>
    </nav>
  );
}

/** Las capas que se prenden y se apagan, solo las que el actor puede ver. */
export function LayersForm({
  view,
  anchor,
  offered,
  layers,
}: {
  view: CalendarView;
  anchor: string;
  offered: CalendarLayer[];
  layers: CalendarLayer[];
}) {
  const layerLabels = tLabels("T-4919", CALENDAR_LAYERS);
  const [, , , , , , legend, apply] = tList("T-4918");
  return (
    <form action="/admin/calendario" method="get" className="admin-calendar-layers">
      <HiddenFields values={{ vista: view, fecha: anchor }} />
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="etiqueta-corta mr-2 text-tinta-secundaria">{legend}</legend>
        {offered.map((layer) => (
          <label key={layer} className="admin-calendar-layer" data-capa={layer}>
            <input
              type="checkbox"
              name="capas"
              value={layer}
              defaultChecked={layers.includes(layer)}
            />
            {layerLabels[layer]}
          </label>
        ))}
        <button type="submit" className="boton-secundario min-h-9 px-3 py-1 text-sm">
          {apply}
        </button>
      </fieldset>
    </form>
  );
}
