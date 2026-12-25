import type { ReactNode } from "react";
import { EventApprovalBadge, RiskBadge } from "@/app/admin/_kit/event-approval";
import { SelectField, TextAreaField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { RequiredSelect } from "@/app/admin/_kit/RequiredSelect";
import { editionLabel, listEditionsByCommittee } from "@/modules/events";
import {
  type EventApprovalListRow,
  getEventApprovalDetail,
  RISK_LEVELS,
  riskLevelLabel,
} from "@/modules/finance";
import type { InternalCommittee } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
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
  const [title, , , edicion, , requestLabel] = tList("T-2299");
  return (
    <section aria-labelledby="avales-comite" className="flex flex-col gap-3">
      <h3 id="avales-comite" className="text-display-md">
        {title}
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
      <RecordForm
        action={requestApprovalAction}
        hidden={{ slug: committee.slug, budgetId }}
        className="flex max-w-xl flex-col gap-3"
      >
        <EventFields prefix="aval">
          <SelectField
            id="aval-editionId"
            label={edicion}
            name="editionId"
            defaultValue=""
            blank="—"
            options={editions.map((item) => ({
              value: item.id,
              label: editionLabel(item),
            }))}
          />
        </EventFields>
        <AdminSubmitButton type="submit" className="boton-secundario self-start">
          {requestLabel}
        </AdminSubmitButton>
      </RecordForm>
    </section>
  );
}

function Approval({ slug, item }: { slug: string; item: EventApprovalListRow }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{item.title}</span> · {formatDay(item.eventOn)}
      <EventApprovalBadge status={item.status} />
      <RiskBadge level={item.riskLevel} />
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
  const [returnedText, sendLabel, , formTitle] = tList("T-5109");
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border-2 border-borde p-3">
      <p className="m-0">{returnedText}</p>
      {note ? <p className="m-0 whitespace-pre-line">{note}</p> : null}
      <details>
        <summary className="cursor-pointer font-semibold">{formTitle}</summary>
        <RecordForm
          action={resubmitApprovalAction}
          hidden={{ slug, approvalId: item.id }}
          className="mt-3 flex max-w-xl flex-col gap-3"
        >
          <EventFields prefix={`version-${item.id}`} item={item} />
          <AdminSubmitButton type="submit" className="boton-secundario self-start">
            {sendLabel}
          </AdminSubmitButton>
        </RecordForm>
      </details>
    </div>
  );
}

/** Lo que lleva un aval, al pedirlo y al corregir `item`; `children` va después de la fecha. */
function EventFields({
  prefix,
  item,
  children,
}: {
  prefix: string;
  item?: EventApprovalListRow;
  children?: ReactNode;
}) {
  const [, eventLabel, dateLabel, , descriptionLabel] = tList("T-2299");
  return (
    <>
      <TextField
        id={`${prefix}-title`}
        label={eventLabel}
        name="title"
        required
        defaultValue={item?.title}
      />
      <TextField
        id={`${prefix}-eventOn`}
        label={dateLabel}
        name="eventOn"
        type="date"
        required
        defaultValue={item?.eventOn}
      />
      {children}
      <TextAreaField
        id={`${prefix}-description`}
        label={descriptionLabel}
        name="description"
        rows={3}
        defaultValue={item?.description}
      />
      <RiskFields prefix={prefix} item={item} />
    </>
  );
}

/** El semáforo que declara el comité, con su porqué. */
function RiskFields({ prefix, item }: { prefix: string; item: EventApprovalListRow | undefined }) {
  const [riskLabel, reasonLabel] = tList("T-5103");
  return (
    <>
      <RequiredSelect
        id={`${prefix}-riskLevel`}
        label={riskLabel}
        name="riskLevel"
        defaultValue={item?.riskLevel ?? ""}
        options={RISK_LEVELS.map((level) => ({ value: level, label: riskLevelLabel(level) }))}
      />
      <TextAreaField
        id={`${prefix}-riskJustification`}
        label={reasonLabel}
        name="riskJustification"
        required
        minLength={2}
        maxLength={1000}
        rows={2}
        defaultValue={item?.riskJustification ?? ""}
      />
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-5104")}</p>
    </>
  );
}
