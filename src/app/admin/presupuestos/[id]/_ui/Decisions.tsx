import { APPROVERS, type BudgetSummary, LATE_BUDGET_SANCTION_PERCENT } from "@/modules/finance";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { FinancialApprovals } from "../../../_kit/FinancialApprovals";
import {
  approveAction,
  closeAction,
  openAction,
  requestBudgetApprovalAction,
  sanctionAction,
} from "../actions";
import { civil } from "./format";
import { Section } from "./Section";

type Budget = BudgetSummary["budget"];

// La única aprobación que anota ADMIN: la de la VP Financiera se pide como aval (ADR-208).
const APPROVER = "STUDENT_DEVELOPMENT";

function ApprovalForm({ budgetId }: { budgetId: string }) {
  const registrarAprobacion = tList("T-2303")[0];
  const [quienAprueba, fecha] = tList("T-2312");
  return (
    <ActionForm action={approveAction} className="flex flex-wrap items-end gap-3">
      <AdminFormBody>
        <input type="hidden" name="budgetId" value={budgetId} />
        <Campo id="aprobacion-approver" label={quienAprueba}>
          <select id="aprobacion-approver" name="approver" required className={inputClass}>
            <option value={APPROVER}>{tLabels("T-2304", APPROVERS)[APPROVER] ?? APPROVER}</option>
          </select>
        </Campo>
        <Campo id="aprobacion-on" label={fecha}>
          <input
            id="aprobacion-on"
            name="on"
            type="date"
            required
            defaultValue={todayKey()}
            className={inputClass}
          />
        </Campo>
        <AdminSubmitButton type="submit" className="boton-secundario">
          {registrarAprobacion}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

function StatusForm({ budget }: { budget: Budget }) {
  const draft = budget.status === "DRAFT";
  const [, abrir, cerrar] = tList("T-2303");
  return (
    <ActionForm action={draft ? openAction : closeAction}>
      <AdminFormBody>
        <input type="hidden" name="budgetId" value={budget.id} />
        <AdminSubmitButton type="submit" className={draft ? "boton-primario" : "boton-secundario"}>
          {draft ? abrir : cerrar}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

export function Approvals({ summary: { budget, financialApprovals } }: { summary: BudgetSummary }) {
  const [, , , aprobDE, aprobVP] = tList("T-2288");
  const approvedOn = (key: string | null) => (key ? civil(key) : "—");
  return (
    <Section id="aprobaciones" title={tList("T-2302")[0]}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2305")}</p>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-5217")}</p>
      <p className="text-sm">
        {aprobDE}: {approvedOn(budget.studentDevelopmentApprovedOn)} · {aprobVP}:{" "}
        {approvedOn(budget.vpFinanceApprovedOn)}
      </p>
      <FinancialApprovals
        budget={budget}
        history={financialApprovals}
        action={requestBudgetApprovalAction}
      />
      {budget.status === "CLOSED" ? null : (
        <div className="flex flex-wrap items-end gap-4">
          <ApprovalForm budgetId={budget.id} />
          <StatusForm budget={budget} />
        </div>
      )}
    </Section>
  );
}

export function Sanction({ budget }: { budget: Budget }) {
  const aplicarSancion = tList("T-2303")[3];
  const [, , porcentaje, motivo] = tList("T-2312");
  const [, , , , , sancionCampo, motivoSancion] = tList("T-2288");
  return (
    <Section id="sancion" title={tList("T-2302")[1]}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2306")}</p>
      <p className="text-sm">
        {sancionCampo}: {budget.sanctionPercent} %
        {budget.sanctionReason ? ` · ${motivoSancion}: ${budget.sanctionReason}` : ""}
      </p>
      {budget.status === "CLOSED" ? null : (
        <ActionForm action={sanctionAction} className="flex flex-wrap items-end gap-3">
          <AdminFormBody>
            <input type="hidden" name="budgetId" value={budget.id} />
            <Campo id="sancion-percent" label={porcentaje}>
              <input
                id="sancion-percent"
                name="percent"
                type="number"
                min={0}
                max={100}
                step="0.01"
                defaultValue={String(budget.sanctionPercent || LATE_BUDGET_SANCTION_PERCENT)}
                className={inputClass}
              />
            </Campo>
            <Campo id="sancion-reason" label={motivo}>
              <input id="sancion-reason" name="reason" required className={inputClass} />
            </Campo>
            <AdminSubmitButton type="submit" className="boton-secundario">
              {aplicarSancion}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      )}
    </Section>
  );
}
