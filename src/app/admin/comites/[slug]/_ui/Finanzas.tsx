import { createId } from "@paralleldrive/cuid2";
import { BudgetLinesTable } from "@/app/admin/_kit/BudgetLinesTable";
import { ContractDetails } from "@/app/admin/_kit/ContractDetails";
import { FinancialApprovals } from "@/app/admin/_kit/FinancialApprovals";
import {
  type BudgetSummary,
  budgetKindLabel,
  CONTRACT_FILE_MAX_BYTES,
  CONTRACT_FILE_SLOTS,
  contractStatusLabel,
  type EventApprovalListRow,
  getBudgetSummary,
  listCommitteeBudgets,
  listContracts,
  listEventApprovals,
} from "@/modules/finance";
import type { InternalCommittee } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { formatExactMoney } from "@/shared/lib/money";
import { AppLink as Link } from "@/shared/ui/AppLink";
import {
  desistPurchaseAction,
  recordPurchasePaymentAction,
  requestBudgetApprovalAction,
  submitContractAction,
  withdrawPurchaseAction,
} from "../actions";
import { PrerequestForm, PurchaseForm, TransferForm } from "./BudgetForms";
import { ContractForm } from "./ContractForm";
import { EventApprovals } from "./EventApprovals";
import { areaHref } from "./href";

/**
 * Área Finanzas (ADR-059): los presupuestos del año calendario en curso, los contratos y los avales de
 * evento. Los rubros y los montos los fija la junta.
 */
export async function Finanzas({
  committee,
  guardado,
}: {
  committee: InternalCommittee;
  guardado: string;
}) {
  const { slug } = committee;
  const year = Number.parseInt(todayKey().slice(0, 4), 10);
  const [rows, approvals] = await Promise.all([
    listCommitteeBudgets(committee.id, year),
    listEventApprovals({ committeeId: committee.id }),
  ]);
  const summaries = await Promise.all(rows.map((row) => getBudgetSummary(row.id)));
  const budgets = summaries.filter((summary) => summary !== null);
  const done = doneText(guardado);

  return (
    <section aria-label={tList("T-2174")[4]} className="flex flex-col gap-8">
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2205")}</p>
      <Link
        className="boton-secundario self-start"
        href={`/admin/cotizaciones?comite=${encodeURIComponent(slug)}`}
      >
        {t("T-5700")}
      </Link>
      {done ? (
        <output className="block rounded-xl border-2 border-borde px-4 py-2 text-sm">{done}</output>
      ) : null}
      {budgets.length === 0 ? <p className="text-lg">{t("T-2197", { año: year })}</p> : null}
      {budgets.map((summary) => (
        <Budget key={summary.budget.id} slug={slug} summary={summary} approvals={approvals} />
      ))}
      <Contracts committee={committee} />
      <EventApprovals
        committee={committee}
        approvals={approvals}
        budgetId={budgets[0]?.budget.id ?? ""}
      />
    </section>
  );
}

function doneText(guardado: string): string | undefined {
  switch (guardado) {
    case "compra":
      return t("T-2198");
    case "pago":
      return t("T-5166");
    case "contrato":
      return tList("T-5175")[2];
    case "traslado":
      return t("T-2199");
    case "aval-presupuesto":
      return tList("T-5159")[2];
    case "presolicitud":
      return tList("T-2298")[4];
    case "aval":
      return tList("T-2299")[6];
    case "version":
      return tList("T-5109")[2];
    case "retirada":
      return tList("T-5215")[0];
    case "desistida":
      return tList("T-5215")[1];
  }
}

function budgetTitle({ kind, title, year }: BudgetSummary["budget"]): string {
  return kind === "EXTRAORDINARY"
    ? t("T-2309", { actividad: title })
    : `${t("T-2190", { año: year }).split(" · ")[0]} · ${budgetKindLabel(kind)}`;
}

function Budget({
  slug,
  summary: { budget, lines, rawLines, totals, prerequests, financialApprovals },
  approvals,
}: {
  slug: string;
  summary: BudgetSummary;
  approvals: EventApprovalListRow[];
}) {
  const [tituloPresupuesto, rubrosTitulo] = tList("T-2190");
  return (
    <section
      aria-labelledby={`presupuesto-${budget.id}`}
      className="flex flex-col gap-4 rounded-[var(--radius-cartel)] border border-borde p-4"
    >
      <h3 id={`presupuesto-${budget.id}`} className="text-display-md">
        {budgetTitle(budget)}
      </h3>
      <p className="text-sm">
        {t("T-2310", {
          asignado: formatExactMoney(totals.assigned),
          gastado: formatExactMoney(totals.spent),
          comprometido: formatExactMoney(totals.committed),
          disponible: formatExactMoney(totals.available),
        })}
        {budget.status !== "OPEN" ? (
          <span className="text-tinta-suave"> · {t("T-2204", { año: budget.year })}</span>
        ) : null}
      </p>
      <FinancialApprovals
        budget={budget}
        history={financialApprovals}
        action={requestBudgetApprovalAction}
        paymentAction={recordPurchasePaymentAction}
        withdrawAction={withdrawPurchaseAction}
        desistAction={desistPurchaseAction}
        slug={slug}
      />
      <BudgetLinesTable label={`${rubrosTitulo} ${tituloPresupuesto}`.trim()} lines={lines} />
      {budget.status === "OPEN" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <PrerequestForm
            slug={slug}
            budgetId={budget.id}
            months={prerequests.map((item) => item.month)}
          />
          <PurchaseForm slug={slug} budget={budget} lines={rawLines} approvals={approvals} />
          <TransferForm slug={slug} budget={budget} lines={rawLines} approvals={approvals} />
        </div>
      ) : null}
    </section>
  );
}

async function Contracts({ committee: { id, slug } }: { committee: InternalCommittee }) {
  const contracts = await listContracts({ committeeId: id });
  const fields = tList("T-5171");
  const slotLabels = tLabels("T-5172", CONTRACT_FILE_SLOTS);
  return (
    <section aria-labelledby="contratos-comite" className="flex flex-col gap-3">
      <h3 id="contratos-comite" className="text-display-md">
        {fields[0]}
      </h3>
      {contracts.map((row) => (
        <details key={row.id} className="rounded-xl border border-borde p-3">
          <summary>
            {row.title} · {contractStatusLabel(row.status)}
          </summary>
          <ContractDetails row={row} />
        </details>
      ))}
      <ContractForm
        key={slug}
        id={createId()}
        maxBytes={CONTRACT_FILE_MAX_BYTES}
        uploadPath={`/api/contratos/subidas/${slug}`}
        successPath={areaHref(slug, "finanzas", { guardado: "contrato" })}
        submitAction={submitContractAction.bind(null, slug)}
        slots={CONTRACT_FILE_SLOTS.map((slot) => ({ slot, label: slotLabels[slot] }))}
        fields={fields}
        invalid={t("T-5174")}
        progress={tList("T-5177")}
      />
    </section>
  );
}
