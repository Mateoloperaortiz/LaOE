import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single, withQuery } from "@/app/_lib/search";
import {
  getQuoteWorkspace,
  QUOTE_STATES,
  type QuoteWorkspace,
  quoteCheckDate,
} from "@/modules/finance";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { base, financeAccess } from "./access";
import { Companions, Suppliers } from "./Directory";
import { QuoteEditor } from "./QuoteEditor";
import { Review } from "./Review";

export const metadata: Metadata = { title: t("T-5660") };
type Query = Record<string, string | string[] | undefined>;

function QuoteBoard({ data, query }: { data: QuoteWorkspace; query: Query }) {
  const { access, quotes, options } = data;
  const selected = access.committees.find(
    (c) => c.id === single(query.comite) || c.slug === single(query.comite),
  );
  const event = single(query.evento);
  const line = single(query.rubro);
  const state = single(query.estado);
  const [committeeLabel, eventLabel, lineLabel, stateLabel, all, filter, clear] = tList("T-5668");
  const stateLabels = tLabels("T-5663", QUOTE_STATES);
  const filters = { comite: selected?.id ?? "", evento: event, rubro: line, estado: state };
  const back = withQuery(base, filters);
  const canEdit = (item: (typeof quotes)[number]) =>
    options.some((o) => o.id === item.eventId && o.lines.some((l) => l.id === item.lineId));
  const editId = single(query.editar);
  const previous = quotes.find((row) => row.id === editId && canEdit(row));
  const create = single(query.nuevo) === "1";
  const canSubmit = selected ? selected.canSubmit : access.committees.some((c) => c.canSubmit);
  const available = selected
    ? options.some((e) => e.committeeId === selected.id)
    : options.length > 0;
  if ((create && canSubmit && available) || previous)
    return (
      <QuoteEditor
        data={data}
        previous={previous}
        selected={{ committee: selected?.id ?? "", event, line }}
        back={withQuery(back, previous ? { editar: previous.id } : { nuevo: "1" })}
        cancel={back}
      />
    );
  const groups = new Map<string, QuoteWorkspace["quotes"][number][]>();
  const matches = quotes.filter(
    (q) =>
      (!event || q.eventId === event) &&
      (!line || q.lineId === line) &&
      (!state || q.state === state),
  );
  for (const item of matches) {
    const key = `${item.eventId}:${item.lineId}`;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  const events = new Map(quotes.map((r) => [r.eventId, `${r.eventTitle} · ${r.eventOn}`]));
  const lines = new Map(
    quotes.map((r) => [r.lineId, [r.line, r.budget].filter(Boolean).join(" · ")]),
  );
  if (!access.committees.length && access.caf) return <p>{t("T-5695")}</p>;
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
      {selected?.canSubmit ||
      (access.committees.length === 1 && access.committees[0]?.canSubmit) ? (
        <Link
          className="text-sm"
          href={`/admin/comites/${selected?.slug ?? access.committees[0]?.slug}?area=finanzas`}
        >
          {t("T-5701")}
        </Link>
      ) : null}
      {editId && !previous ? <Banner tone="aviso" title={t("T-5681")} /> : null}
      <ActionForm
        method="get"
        action={base}
        className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        key={back}
      >
        <Campo id="comite" label={committeeLabel}>
          <select id="comite" name="comite" className={inputClass} defaultValue={filters.comite}>
            <option value="">{all}</option>
            {access.committees.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="evento" label={eventLabel}>
          <select id="evento" name="evento" className={inputClass} defaultValue={event}>
            <option value="">{all}</option>
            {[...events].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="rubro" label={lineLabel}>
          <select id="rubro" name="rubro" className={inputClass} defaultValue={line}>
            <option value="">{all}</option>
            {[...lines].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="estado" label={stateLabel}>
          <select id="estado" name="estado" className={inputClass} defaultValue={state}>
            <option value="">{all}</option>
            {QUOTE_STATES.map((s) => (
              <option key={s} value={s}>
                {stateLabels[s]}
              </option>
            ))}
          </select>
        </Campo>
        <div className="col-span-full flex flex-wrap items-center gap-3">
          <AdminSubmitButton className="boton-secundario">{filter}</AdminSubmitButton>
          {Object.values(filters).some(Boolean) ? (
            <Link href={base} className="inline-flex min-h-11 items-center text-sm">
              {clear}
            </Link>
          ) : null}
          <output className="text-sm font-medium sm:ml-auto">
            {t("T-5702", { n: matches.length })}
          </output>
        </div>
      </ActionForm>
      {matches.length === 0 ? <p className="text-tinta-suave">{t("T-5676")}</p> : null}
      {[...groups].map(([key, items]) => {
        const item = items[0];
        const committee = access.committees.find((c) => c.id === item?.committeeId);
        if (!item || !committee) return null;
        return (
          <section key={key} className="min-w-0 border-borde border-t pt-5">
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
                  expanded={single(query.revision) === row.id}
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
      })}
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { actor, grants } = await financeAccess();
  const view = single(query.vista);
  const sourceId = single(query.desde);
  const data = await getQuoteWorkspace(actor.personId, grants, {
    view,
    committeeId: single(query.comite),
    sourceId,
  });
  if (!data) redirect("/admin");
  const [title, suppliers, companions] = tList("T-5662");
  const tabs = [
    { label: title, href: base, active: !data.team && view !== "proveedores" },
    {
      label: suppliers,
      href: withQuery(base, { vista: "proveedores" }),
      active: view === "proveedores",
    },
    ...(data.access.vp
      ? [{ label: companions, href: withQuery(base, { vista: "caf" }), active: Boolean(data.team) }]
      : []),
  ];
  const [quote, review, supplier, companion] = tList("T-5697");
  const saved = new Map(Object.entries({ quote, review, supplier, companion })).get(
    single(query.guardado),
  );
  const error = single(query.error);
  return (
    <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <ScreenHeader
        title={tabs.find((tab) => tab.active)?.label}
        description={t(data.team ? "T-5693" : view === "proveedores" ? "T-5687" : "T-5661")}
      />
      <nav className="flex flex-wrap gap-x-5 border-b border-borde" aria-label={t("T-5660")}>
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 py-2 text-sm font-semibold no-underline hover:underline ${tab.active ? "border-titulo text-titulo" : "border-transparent text-tinta-suave"}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {error ? (
        <Banner tone="error" title={error} />
      ) : saved ? (
        <Banner tone="exito" title={saved} />
      ) : null}
      {data.team ? (
        <Companions team={data.team} />
      ) : view === "proveedores" ? (
        <Suppliers
          data={data}
          query={single(query.q).slice(0, 200)}
          sourceId={sourceId}
          newNote={single(query.nuevo) === "1"}
        />
      ) : (
        <QuoteBoard data={data} query={query} />
      )}
    </div>
  );
}
