import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single, withQuery } from "@/app/_lib/search";
import {
  getCompanionAssignments,
  getQuoteAccess,
  getQuoteBoard,
  getSupplierNotes,
} from "@/modules/finance";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { QUOTES_PATH, requireQuotesActor } from "./access";
import { QuoteBoard } from "./Board";
import { Companions } from "./Companions";
import { Suppliers } from "./Suppliers";

export const metadata: Metadata = { title: t("T-5660") };

const VIEW_DESCRIPTION = {
  cotizaciones: "T-5661",
  proveedores: "T-5687",
  caf: "T-5693",
} as const;

export default async function Page({ searchParams }: PageProps<"/admin/cotizaciones">) {
  const query = await searchParams;
  const { actor, grants } = await requireQuotesActor();
  const access = await getQuoteAccess(actor.personId, grants);
  if (!access) redirect("/admin");
  const requested = single(query.vista);
  const view =
    requested === "proveedores" || (requested === "caf" && access.vp) ? requested : "cotizaciones";
  const sourceId = single(query.desde);
  const [title, suppliers, companions] = tList("T-5662");
  const tabs = [
    { label: title, href: QUOTES_PATH, active: view === "cotizaciones" },
    {
      label: suppliers,
      href: withQuery(QUOTES_PATH, { vista: "proveedores" }),
      active: view === "proveedores",
    },
    ...(access.vp
      ? [
          {
            label: companions,
            href: withQuery(QUOTES_PATH, { vista: "caf" }),
            active: view === "caf",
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
        description={t(VIEW_DESCRIPTION[view])}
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
        <Banner tone="success" title={saved} />
      ) : null}
      {view === "caf" ? (
        <Companions assignments={await getCompanionAssignments(access)} />
      ) : view === "proveedores" ? (
        <Suppliers
          access={access}
          data={await getSupplierNotes(access, sourceId)}
          query={single(query.q).slice(0, 200)}
          sourceId={sourceId}
          newNote={single(query.nuevo) === "1"}
        />
      ) : (
        <QuoteBoard
          access={access}
          data={await getQuoteBoard(access, single(query.comite))}
          query={query}
        />
      )}
    </div>
  );
}
