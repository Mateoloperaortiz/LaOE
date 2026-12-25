import { type SearchParams, single, withQuery } from "@/app/_lib/search";
import { QUOTE_STATES, type QuoteWorkspace, quoteCheckDate } from "@/modules/finance";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { base } from "./access";
import { QuoteEditor } from "./QuoteEditor";
import { Review } from "./Review";

type Quote = QuoteWorkspace["quotes"][number];
type Filters = { comite: string; evento: string; rubro: string; estado: string };

function FilterSelect({
  id,
  label,
  value,
  options,
}: {
  id: keyof Filters;
  label: string;
  value: string;
  options: Iterable<[value: string, label: string]>;
}) {
  const all = tList("T-5668")[4];
  return (
    <Campo id={id} label={label}>
      <select id={id} name={id} className={inputClass} defaultValue={value}>
        <option value="">{all}</option>
        {[...options].map(([key, title]) => (
          <option key={key} value={key}>
            {title}
          </option>
        ))}
      </select>
    </Campo>
  );
}

function QuoteFilters({
  data: { access, quotes },
  filters,
  matches,
}: {
  data: QuoteWorkspace;
  filters: Filters;
  matches: number;
}) {
  const [committee, event, line, state, , filter, clear] = tList("T-5668");
  const stateLabels = tLabels("T-5663", QUOTE_STATES);
  const events = new Map(quotes.map((r) => [r.eventId, `${r.eventTitle} · ${r.eventOn}`]));
  const lines = new Map(
    quotes.map((r) => [r.lineId, [r.line, r.budget].filter(Boolean).join(" · ")]),
  );
  return (
    <ActionForm
      method="get"
      action={base}
      className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      <FilterSelect
        id="comite"
        label={committee}
        value={filters.comite}
        options={access.committees.map((c) => [c.id, c.name])}
      />
      <FilterSelect id="evento" label={event} value={filters.evento} options={events} />
      <FilterSelect id="rubro" label={line} value={filters.rubro} options={lines} />
      <FilterSelect
        id="estado"
        label={state}
        value={filters.estado}
        options={QUOTE_STATES.map((s) => [s, stateLabels[s]])}
      />
      <div className="col-span-full flex flex-wrap items-center gap-3">
        <AdminSubmitButton className="boton-secundario">{filter}</AdminSubmitButton>
        {Object.values(filters).some(Boolean) ? (
          <Link href={base} className="inline-flex min-h-11 items-center text-sm">
            {clear}
          </Link>
        ) : null}
        <output className="text-sm font-medium sm:ml-auto">{t("T-5702", { n: matches })}</output>
      </div>
    </ActionForm>
  );
}

/** Las cotizaciones de un mismo rubro y evento, para compararlas. */
function QuoteGroup({
  items,
  access,
  back,
  expandedId,
  canEdit,
}: {
  items: Quote[];
  access: QuoteWorkspace["access"];
  back: string;
  expandedId: string;
  canEdit: (item: Quote) => boolean;
}) {
  const item = items[0];
  const committee = access.committees.find((c) => c.id === item?.committeeId);
  if (!item || !committee) return null;
  return (
    <section className="min-w-0 border-borde border-t pt-5">
      <div className="rounded-control bg-fondo-suave p-4">
        <p className="mb-1 text-sm text-tinta-suave">
          {committee.name} · {formatDate(new Date(`${item.eventOn}T12:00:00Z`))}
        </p>
        <h2>
          {item.eventTitle} · {item.line}
        </h2>
        <p className="mt-1 text-sm">
          {t("T-5685", { fecha: formatDate(quoteCheckDate(item.eventOn)) })}
        </p>
      </div>
      <div className="divide-y divide-borde">
        {items.map((row) => (
          <Review
            item={row}
            key={row.id}
            committee={committee}
            actorId={access.personId}
            back={back}
            expanded={expandedId === row.id}
            canEdit={canEdit(row)}
          />
        ))}
      </div>
      {canEdit(item) ? (
        <Link
          href={withQuery(base, {
            nuevo: "1",
            evento: item.eventId,
            rubro: item.lineId,
            comite: item.committeeId,
          })}
          className="inline-flex min-h-11 items-center text-sm font-semibold"
        >
          {t("T-5710")}
        </Link>
      ) : null}
    </section>
  );
}

function groupByLine(quotes: Quote[]): Map<string, Quote[]> {
  const groups = new Map<string, Quote[]>();
  for (const item of quotes) {
    const key = `${item.eventId}:${item.lineId}`;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function matchesFilters(item: Quote, filters: Filters): boolean {
  return (
    (!filters.evento || item.eventId === filters.evento) &&
    (!filters.rubro || item.lineId === filters.rubro) &&
    (!filters.estado || item.state === filters.estado)
  );
}

/** Cómo enviar una cotización, o por qué no se puede, y el paso a las finanzas del comité. */
function BoardHeader({
  back,
  canSubmit,
  available,
  own,
}: {
  back: string;
  canSubmit: boolean;
  available: boolean;
  own: QuoteWorkspace["access"]["committees"][number] | undefined;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-5704")}</p>
        {canSubmit && available ? (
          <Link href={withQuery(back, { nuevo: "1" })} className="boton-primario">
            {t("T-5669")}
          </Link>
        ) : null}
      </div>
      {canSubmit && !available ? (
        <p className="rounded-control bg-fondo-suave p-4">{t("T-5675")}</p>
      ) : null}
      {own?.canSubmit ? (
        <Link className="text-sm" href={`/admin/comites/${own.slug}?area=finanzas`}>
          {t("T-5701")}
        </Link>
      ) : null}
    </>
  );
}

export function QuoteBoard({ data, query }: { data: QuoteWorkspace; query: SearchParams }) {
  const { access, quotes, options } = data;
  const committeeParam = single(query.comite);
  const selected = access.committees.find(
    (c) => c.id === committeeParam || c.slug === committeeParam,
  );
  const filters = {
    comite: selected?.id ?? "",
    evento: single(query.evento),
    rubro: single(query.rubro),
    estado: single(query.estado),
  };
  const back = withQuery(base, filters);
  const canEdit = (item: Quote) =>
    options.some((o) => o.id === item.eventId && o.lines.some((l) => l.id === item.lineId));
  const editId = single(query.editar);
  const previous = quotes.find((row) => row.id === editId && canEdit(row));
  const canSubmit = (selected ? [selected] : access.committees).some((c) => c.canSubmit);
  const available = options.some((e) => !selected || e.committeeId === selected.id);
  if ((single(query.nuevo) === "1" && canSubmit && available) || previous)
    return (
      <QuoteEditor
        data={data}
        previous={previous}
        selected={{ committee: filters.comite, event: filters.evento, line: filters.rubro }}
        back={withQuery(back, previous ? { editar: previous.id } : { nuevo: "1" })}
        cancel={back}
      />
    );
  if (!access.committees.length && access.caf) return <p>{t("T-5695")}</p>;
  const matches = quotes.filter((item) => matchesFilters(item, filters));
  const own = selected ?? (access.committees.length === 1 ? access.committees[0] : undefined);
  return (
    <>
      <BoardHeader back={back} canSubmit={canSubmit} available={available} own={own} />
      {editId && !previous ? <Banner tone="aviso" title={t("T-5681")} /> : null}
      <QuoteFilters key={back} data={data} filters={filters} matches={matches.length} />
      {matches.length === 0 ? <p className="text-tinta-suave">{t("T-5676")}</p> : null}
      {[...groupByLine(matches)].map(([key, items]) => (
        <QuoteGroup
          key={key}
          items={items}
          access={access}
          back={back}
          expandedId={single(query.revision)}
          canEdit={canEdit}
        />
      ))}
    </>
  );
}
