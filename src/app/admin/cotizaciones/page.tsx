import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type SearchParams, single, withQuery } from "@/app/_lib/search";
import { getQuoteWorkspace } from "@/modules/finance";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { financeAccess, QUOTES_PATH } from "./access";
import { QuoteBoard } from "./Board";
import { Companions, Suppliers } from "./Directory";

export const metadata: Metadata = { title: t("T-5660") };

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const { actor, grants } = await financeAccess();
  const view = single(query.vista);
  const sourceId = single(query.desde);
  const data = await getQuoteWorkspace(actor.personId, grants, {
    view,
    committeeIdOrSlug: single(query.comite),
    sourceId,
  });
  if (!data) redirect("/admin");
  const [title, suppliers, companions] = tList("T-5662");
  const tabs = [
    { label: title, href: QUOTES_PATH, active: !data.assignments && view !== "proveedores" },
    {
      label: suppliers,
      href: withQuery(QUOTES_PATH, { vista: "proveedores" }),
      active: view === "proveedores",
    },
    ...(data.access.vp
      ? [
          {
            label: companions,
            href: withQuery(QUOTES_PATH, { vista: "caf" }),
            active: Boolean(data.assignments),
          },
        ]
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
        description={t(data.assignments ? "T-5693" : view === "proveedores" ? "T-5687" : "T-5661")}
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
      {data.assignments ? (
        <Companions assignments={data.assignments} />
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
