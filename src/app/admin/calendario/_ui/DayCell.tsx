import { t, tList } from "@/shared/copy";
import { civilNoon } from "@/shared/lib/dates-pure";
import { AppLink as Link } from "@/shared/ui/AppLink";
import type { CalendarItem } from "./items";

const DAY_LABEL = new Intl.DateTimeFormat("es-CO", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** Un día de la cuadrícula. Con `limit` muestra los primeros y un enlace a la semana con el resto. */
export function DayCell({
  day,
  items,
  clashes,
  limit,
  weekHref,
  isToday,
  isOutside,
}: {
  day: string;
  items: CalendarItem[];
  clashes: Set<string>;
  limit: number | undefined;
  weekHref: string;
  isToday: boolean;
  /** De otro mes, en la vista de mes. */
  isOutside: boolean;
}) {
  const shown = items.slice(0, limit);
  return (
    <section
      aria-label={DAY_LABEL.format(civilNoon(day))}
      className="admin-calendar-day"
      data-hoy={isToday ? "true" : undefined}
      data-fuera={isOutside ? "true" : undefined}
    >
      <p className="admin-calendar-date">{Number(day.slice(8, 10))}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {shown.map((item) => (
          <li key={`${item.id}-${day}`}>
            <Link
              href={item.href}
              className="admin-calendar-item"
              data-capa={item.layer}
              data-area={item.area}
              data-cruce={clashes.has(item.id) ? "true" : undefined}
            >
              {item.time ? <span className="admin-calendar-time">{item.time}</span> : null}
              <span>{item.title}</span>
              {clashes.has(item.id) ? (
                <span className="admin-calendar-cruce">{tList("T-5122")[0]}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {items.length > shown.length ? (
        <Link href={weekHref} className="text-xs font-semibold">
          {t("T-4921", { n: items.length - shown.length })}
        </Link>
      ) : null}
    </section>
  );
}
