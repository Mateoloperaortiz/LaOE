import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type SearchParams, single } from "@/app/_lib/search";
import {
  type BudgetSummary,
  budgetKindLabel,
  budgetStatusLabel,
  getBudgetSummary,
} from "@/modules/finance";
import { requireAdminActor } from "@/modules/identity";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { formatExactMoney } from "@/shared/lib/money";
import { isRecordId } from "@/shared/lib/record-id";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Approvals, Sanction } from "./_ui/Decisions";
import { Lines } from "./_ui/Lines";
import { EventApprovals, Movements, Prerequests } from "./_ui/Records";

// Detalle de un presupuesto (ADR-059, ADR-060): rubros, aprobaciones, apertura y cierre, sanción,
// presolicitudes, avales (la Presidencia decide) y movimientos. ADMIN anota la aprobación de
// Desarrollo Estudiantil y pide el aval de la VP Financiera, que lo decide en su Mesa (ADR-208).

export async function generateMetadata({
  params,
}: PageProps<"/admin/presupuestos/[id]">): Promise<Metadata> {
  const { id } = await params;
  const summary = isRecordId(id) ? await getBudgetSummary(id) : null;
  const [, singular] = tList("T-2200");
  return {
    title: summary
      ? `${singular} · ${summary.budget.committeeName} ${summary.budget.year}`
      : singular,
  };
}

function Header({ budget, totals }: Pick<BudgetSummary, "budget" | "totals">) {
  return (
    <header className="flex flex-col gap-2">
      <Link href="/admin/presupuestos" className="text-sm underline">
        {tList("T-2200")[0]}
      </Link>
      <h1 className="text-display-lg">
        {budget.committeeName} · {budget.year} ·{" "}
        {budget.kind === "EXTRAORDINARY"
          ? t("T-2309", { actividad: budget.title })
          : budgetKindLabel(budget.kind)}
      </h1>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Insignia fondo={budget.status === "OPEN" ? "azul" : "paper"}>
          {budgetStatusLabel(budget.status)}
        </Insignia>
        <span>
          {t("T-2310", {
            asignado: formatExactMoney(totals.assigned),
            gastado: formatExactMoney(totals.spent),
            comprometido: formatExactMoney(totals.committed),
            disponible: formatExactMoney(totals.available),
          })}
        </span>
        {budget.submittedOn ? (
          <span className="text-tinta-suave">
            · {tList("T-2288")[2]}: {formatDay(budget.submittedOn)}
          </span>
        ) : null}
      </p>
      {budget.notes ? <p className="max-w-prose text-sm text-tinta-suave">{budget.notes}</p> : null}
    </header>
  );
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/presupuestos/[id]">) {
  const { id } = await params;
  const summary = isRecordId(id) ? await getBudgetSummary(id) : null;
  if (!summary) {
    notFound();
  }
  await requireAdminActor(`/admin/presupuestos/${id}`);
  const search: SearchParams = await searchParams;
  const error = single(search.error);

  return (
    <div className="flex flex-col gap-8">
      <Header budget={summary.budget} totals={summary.totals} />
      {error ? (
        <p role="alert" className="rounded-xl border-2 border-oe-orange px-4 py-2 text-sm">
          {error === "T-260" ? t("T-260") : error}
        </p>
      ) : null}
      {single(search.guardado) === "1" ? (
        <output className="block rounded-xl border-2 border-borde px-4 py-2 text-sm">
          {t("T-2308")}
        </output>
      ) : null}
      <Lines summary={summary} />
      <Approvals summary={summary} />
      <Sanction budget={summary.budget} />
      <Prerequests prerequests={summary.prerequests} />
      <EventApprovals approvals={summary.approvals} />
      <Movements summary={summary} />
    </div>
  );
}
