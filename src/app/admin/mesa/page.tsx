import type { Metadata } from "next";
import { RiesgoBadge } from "@/app/admin/_kit/aval";
import { loadDesk } from "@/app/admin/_kit/desk";
import {
  DESK_DATE_KINDS,
  DESK_SECTIONS,
  type DeskItem,
  type DeskSection,
} from "@/app/admin/_kit/desk-items";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { CircleCheckIcon } from "@/shared/ui/icons/CircleCheckIcon";
import { formatCount } from "@/shared/ui/list-navigation";
import { EmptyState } from "@/shared/ui/States";

// La Mesa (ADR-159 regla 3, tramo O2): lo que le toca al actor, agrupado y con lo más urgente arriba
// en cada grupo. Solo lee; cada fila lleva al registro en su pantalla de origen, que lo resuelve.

export const metadata: Metadata = { title: t("T-5044") };

type DateLabels = Record<(typeof DESK_DATE_KINDS)[number], string>;

function ItemDate({ date, dates }: { date: NonNullable<DeskItem["date"]>; dates: DateLabels }) {
  return (
    <span
      className={`admin-desk-date text-secundario ${date.kind === "overdue" ? "font-semibold text-error" : "text-tinta-secundaria"}`}
    >
      {dates[date.kind].replace("{fecha}", formatDate(date.at))}
    </span>
  );
}

// La fecha se acomoda al ancho de cada grupo y deja el asunto completo a la vista.
function ItemRow({ item, dates }: { item: DeskItem; dates: DateLabels }) {
  return (
    <li>
      <Link href={item.href} className="admin-desk-item">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{item.title}</span>
          {item.risk !== undefined ? (
            <span className="mt-1 mb-0.5 flex items-center gap-2 text-secundario text-tinta-secundaria">
              {tList("T-5101")[5]}
              <RiesgoBadge level={item.risk} />
            </span>
          ) : null}
          {item.detail ? (
            <span className="text-secundario text-tinta-secundaria">{item.detail}</span>
          ) : null}
        </span>
        {item.date ? <ItemDate date={item.date} dates={dates} /> : null}
        <ChevronRightIcon size={16} className="shrink-0 text-tinta-secundaria" />
      </Link>
    </li>
  );
}

function Section({
  section,
  label,
  dates,
}: {
  section: DeskSection;
  label: string;
  dates: DateLabels;
}) {
  const id = `mesa-${section.key}`;
  return (
    <section aria-labelledby={id} className="admin-desk-section">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-linea pb-3">
        <h2 id={id} className="admin-group-title">
          {label}
          <span>{section.total}</span>
        </h2>
        {section.href && section.total > section.items.length ? (
          <Link
            href={section.href}
            className="text-secundario text-enlace underline underline-offset-4"
          >
            {t("T-5049", { n: section.total })}
          </Link>
        ) : null}
      </div>
      <ul className="list-none divide-y divide-linea-tenue p-0">
        {section.items.map((item) => (
          <ItemRow key={item.id} item={item} dates={dates} />
        ))}
      </ul>
    </section>
  );
}

export default async function DeskPage() {
  const desk = await loadDesk();
  const [one, other] = tList("T-5504");
  const labels = tLabels("T-5046", DESK_SECTIONS);
  const dates = tLabels("T-5051", DESK_DATE_KINDS);
  const [emptyTitle, emptyDescription] = tList("T-5048");
  return (
    <div className="flex flex-col gap-6">
      <header className="admin-page-header">
        <div>
          <h1>{t("T-5044")}</h1>
          {desk.total > 0 ? (
            <p className="mt-1 text-secundario text-tinta-secundaria">
              {formatCount(desk.total, { one, other })}
            </p>
          ) : null}
        </div>
        {/* En el celular, la Mesa ofrece el modo de campo (ADR-168 regla 5); el CSS lo esconde desde 1024 px. */}
        <Link href="/admin/campo" className="admin-campo-aviso boton-secundario">
          {t("T-4916")}
        </Link>
      </header>
      {desk.sections.length === 0 ? (
        <EmptyState
          tone="exito"
          icon={<CircleCheckIcon size={20} />}
          title={emptyTitle}
          titleAs="h2"
          description={emptyDescription}
        />
      ) : (
        <div className="admin-desk-sections">
          {desk.sections.map((section) => (
            <Section
              key={section.key}
              section={section}
              label={labels[section.key]}
              dates={dates}
            />
          ))}
        </div>
      )}
    </div>
  );
}
