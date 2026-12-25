import type { InteractionView } from "@/modules/crm";
import type { ActorPermission } from "@/modules/identity";
import type { Person360 } from "@/modules/people";
import { Dato } from "@/shared/admin-kit/AdminFields";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { permissionLabel, TIMELINE_FILTERS, type TimelineFilterKey } from "./etiquetas";
import { personHref } from "./person";

/** Las propiedades de la ficha (ADR-169), un dato debajo del otro. */
export function TabResumen({
  data,
  permissions,
  committeeNames,
  lastContact,
  openTasks,
  balance,
  assemblies,
}: {
  data: Person360;
  permissions: ActorPermission[];
  committeeNames: Map<string, string>;
  lastContact: Date | null;
  openTasks: number;
  /** Saldo del término actual, o null sin término. */
  balance: number | null;
  /** Asambleas obligatorias firmadas ("n de total"), o null sin término. */
  assemblies: string | null;
}) {
  const [contacto, tareas, consentimientos, permisos, puntos, asambleas] = tList("T-453");
  const vivos = data.consents.filter((item) => item.live !== null).length;
  return (
    <dl className="flex flex-col gap-4">
      <Dato etiqueta={contacto} valor={lastContact ? formatDateTime(lastContact) : null} />
      <Dato etiqueta={tareas} valor={openTasks} />
      <Dato etiqueta={consentimientos} valor={`${vivos} / ${data.consents.length}`} />
      <Dato
        etiqueta={permisos}
        valor={permissions.map((item) => permissionLabel(item, committeeNames)).join(", ") || null}
      />
      <Dato etiqueta={puntos} valor={balance} />
      <Dato etiqueta={asambleas} valor={assemblies} />
    </dl>
  );
}

type TimelineProps = { personId: string; interactions: InteractionView[]; actorId: string };

export function TabLinea({ filter, ...timeline }: TimelineProps & { filter: TimelineFilterKey }) {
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
  const [, editar, editada] = tList("T-456");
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
              {item.editedAt ? ` · ${editada.replace("{fecha}", formatDate(item.editedAt))}` : ""}
            </span>
            {item.kind === "NOTE" && item.actorId === actorId ? (
              <Link
                href={personHref(personId, "linea", { accion: "nota", nota: item.id })}
                className="font-semibold"
              >
                {editar}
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
