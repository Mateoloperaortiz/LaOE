import { listEditionsByCommittee } from "@/modules/events";
import {
  approvalStatusLabel,
  type EventApprovalListRow,
  getEventApprovalDetail,
  RISK_LEVELS,
  riskLevelLabel,
} from "@/modules/finance";
import type { InternalCommittee } from "@/modules/people";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { RiesgoBadge } from "../../../_kit/aval";
import { civilDate } from "../../../personas/_ui/civil-date";
import { SelectField, TextAreaField, TextField } from "../../../personas/_ui/fields";
import { requestApprovalAction, resubmitApprovalAction } from "../actions";

/**
 * Los avales de evento del comité, que decide la Presidencia: llevan el semáforo de riesgo y, si vuelven
 * con comentarios, aquí se corrigen (ADR-197).
 */
export async function EventApprovals({
  committee,
  approvals,
  budgetId,
}: {
  committee: InternalCommittee;
  approvals: EventApprovalListRow[];
  budgetId: string;
}) {
  const editions = await listEditionsByCommittee(committee.id);
  const [titulo, evento, fecha, edicion, descripcion, pedir] = tList("T-2299");
  return (
    <section aria-labelledby="avales-comite" className="flex flex-col gap-3">
      <h3 id="avales-comite" className="text-display-md">
        {titulo}
      </h3>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2301")}</p>
      {approvals.length === 0 ? (
        <p className="text-sm text-tinta-suave">{tList("T-2311")[2]}</p>
      ) : (
        <ul className="flex list-none flex-col gap-3 p-0 text-sm">
          {approvals.map((item) => (
            <Approval key={item.id} slug={committee.slug} item={item} />
          ))}
        </ul>
      )}
      <ActionForm action={requestApprovalAction} className="flex max-w-xl flex-col gap-3">
        <AdminFormBody>
          <input type="hidden" name="slug" value={committee.slug} />
          <input type="hidden" name="budgetId" value={budgetId} />
          <TextField id="aval-title" label={evento} name="title" required />
          <TextField id="aval-eventOn" label={fecha} name="eventOn" type="date" required />
          <SelectField
            id="aval-editionId"
            label={edicion}
            name="editionId"
            defaultValue=""
            blank="—"
            options={editions.map((item) => ({
              value: item.id,
              label: `${item.eventName} · ${item.name}`,
            }))}
          />
          <TextAreaField id="aval-description" label={descripcion} name="description" rows={3} />
          <RiskFields prefix="aval" />
          <AdminSubmitButton type="submit" className="boton-secundario self-start">
            {pedir}
          </AdminSubmitButton>
        </AdminFormBody>
      </ActionForm>
    </section>
  );
}

const STATUS_COLOR: Partial<Record<EventApprovalListRow["status"], "azul" | "naranja">> = {
  APPROVED: "azul",
  REJECTED: "naranja",
};

function Approval({ slug, item }: { slug: string; item: EventApprovalListRow }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{item.title}</span> · {civilDate(item.eventOn)}
      <Insignia fondo={STATUS_COLOR[item.status] ?? "paper"}>
        {approvalStatusLabel(item.status)}
      </Insignia>
      <RiesgoBadge level={item.riskLevel} />
      {item.decisionNote ? <span className="text-tinta-suave">· {item.decisionNote}</span> : null}
      <Link href={`/admin/avales/${item.id}/imprimir`} className="text-sm">
        {tList("T-5114")[0]}
      </Link>
      {item.status === "RETURNED" ? <Correction slug={slug} item={item} /> : null}
    </li>
  );
}

/** Los comentarios de la última devolución y el formulario de la versión corregida. */
async function Correction({ slug, item }: { slug: string; item: EventApprovalListRow }) {
  const detail = await getEventApprovalDetail(item.id);
  const note = detail?.entries.findLast((entry) => entry.kind === "RETURNED")?.note;
  const [devuelto, enviar, , corregir] = tList("T-5109");
  const [, evento, fecha, , descripcion] = tList("T-2299");
  const prefix = `version-${item.id}`;
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border-2 border-borde p-3">
      <p className="m-0">{devuelto}</p>
      {note ? <p className="m-0 whitespace-pre-line">{note}</p> : null}
      <details>
        <summary className="cursor-pointer font-semibold">{corregir}</summary>
        <ActionForm action={resubmitApprovalAction} className="mt-3 flex max-w-xl flex-col gap-3">
          <AdminFormBody>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="approvalId" value={item.id} />
            <TextField
              id={`${prefix}-title`}
              label={evento}
              name="title"
              required
              defaultValue={item.title}
            />
            <TextField
              id={`${prefix}-eventOn`}
              label={fecha}
              name="eventOn"
              type="date"
              required
              defaultValue={item.eventOn}
            />
            <TextAreaField
              id={`${prefix}-description`}
              label={descripcion}
              name="description"
              rows={3}
              defaultValue={item.description}
            />
            <RiskFields
              prefix={prefix}
              level={item.riskLevel}
              justification={item.riskJustification}
            />
            <AdminSubmitButton type="submit" className="boton-secundario self-start">
              {enviar}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      </details>
    </div>
  );
}

/** El semáforo que declara el comité, con su porqué. */
function RiskFields({
  prefix,
  level = null,
  justification = "",
}: {
  prefix: string;
  level?: EventApprovalListRow["riskLevel"];
  justification?: string;
}) {
  const [riesgo, porQue] = tList("T-5103");
  return (
    <>
      <Campo id={`${prefix}-riskLevel`} label={riesgo}>
        <select
          id={`${prefix}-riskLevel`}
          name="riskLevel"
          required
          className={inputClass}
          defaultValue={level ?? ""}
        >
          <option value="" disabled>
            —
          </option>
          {RISK_LEVELS.map((item) => (
            <option key={item} value={item}>
              {riskLevelLabel(item)}
            </option>
          ))}
        </select>
      </Campo>
      <TextAreaField
        id={`${prefix}-riskJustification`}
        label={porQue}
        name="riskJustification"
        required
        minLength={2}
        maxLength={1000}
        rows={2}
        defaultValue={justification}
      />
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-5104")}</p>
    </>
  );
}
