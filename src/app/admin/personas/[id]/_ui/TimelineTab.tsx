import type { InteractionKind, InteractionView, TimelineFilter } from "@/modules/crm";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { personHref } from "./person";

/** Filtros de la línea de tiempo en el orden de T-454. */
export const TIMELINE_FILTERS = [
  "ALL",
  "NOTE",
  "MEMBERSHIP",
  "COMMITTEES",
  "CONSENT",
  "DATA",
  "IMPORTED",
  "OTHER",
  "PARTICIPATION",
  "FORM",
  "PIPELINE",
  "REQUEST",
  "CALL",
] as const satisfies readonly TimelineFilter[];

/** Los tipos con filtro propio; «Otros» es todo lo demás. */
export const MAIN_KINDS: InteractionKind[] = TIMELINE_FILTERS.filter(
  (key) => key !== "ALL" && key !== "OTHER",
);

type TimelineFilterKey = (typeof TIMELINE_FILTERS)[number];

type TimelineProps = { personId: string; interactions: InteractionView[]; actorId: string };

export function TimelineTab({
  filter,
  ...timeline
}: TimelineProps & { filter: TimelineFilterKey }) {
  const labels = tLabels("T-454", TIMELINE_FILTERS);
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label={labels.ALL} className="flex flex-wrap gap-2">
        {TIMELINE_FILTERS.map((key) => (
          <Link
            key={key}
            href={personHref(timeline.personId, "linea", key === "ALL" ? {} : { tipo: key })}
            aria-current={key === filter ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              key === filter ? "bg-oe-navy text-oe-paper" : "border border-borde text-titulo"
            }`}
          >
            {labels[key] ?? key}
          </Link>
        ))}
      </nav>
      <Timeline {...timeline} />
    </div>
  );
}

/** La actividad reciente de la ficha: sin filtros y con el enlace a la línea completa. */
export function RecentActivity(timeline: TimelineProps) {
  return (
    <div className="flex flex-col gap-4">
      <Timeline {...timeline} />
      <Link
        href={personHref(timeline.personId, "linea")}
        className="self-start text-sm font-semibold underline underline-offset-4"
      >
        {tList("T-4917")[2]}
      </Link>
    </div>
  );
}

function Timeline({ personId, interactions, actorId }: TimelineProps) {
  const [, edit, edited] = tList("T-456");
  if (interactions.length === 0) {
    return <p className="text-tinta-suave">{t("T-457")}</p>;
  }
  return (
    <ol className="flex list-none flex-col gap-3 p-0">
      {interactions.map((item) => (
        <li
          key={item.id}
          className="flex flex-col gap-1 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-tinta-suave">
            <span>
              {formatDateTime(item.occurredAt)} · {item.actorName ?? t("T-515")}
              {item.editedAt ? ` · ${edited.replace("{fecha}", formatDate(item.editedAt))}` : ""}
            </span>
            {item.kind === "NOTE" && item.actorId === actorId ? (
              <Link
                href={personHref(personId, "linea", { accion: "nota", nota: item.id })}
                className="font-semibold"
              >
                {edit}
              </Link>
            ) : null}
          </div>
          {item.kind === "NOTE" && item.body ? (
            <Markdown source={item.body} className="text-sm" />
          ) : (
            <p className="font-semibold">{item.summary}</p>
          )}
        </li>
      ))}
    </ol>
  );
}
