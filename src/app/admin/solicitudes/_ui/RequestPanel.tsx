import { approvalEffect } from "@/app/_lib/approval-effect";
import { TextAreaField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { RecordPanel } from "@/app/admin/_kit/RecordPanel";
import type { RequestView } from "@/modules/crm";
import { AdminFact, AdminField, adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { decideRequestAction } from "../actions";

// Panel de una solicitud: detalle, texto de lo que pasa al aprobar y los dos botones; rechazar pide
// el motivo que la persona va a leer.

function RequestFacts({ request }: { request: RequestView }) {
  const [person, , detail, requestedAt, status, decidedBy] = tList("T-998");
  return (
    <dl className="grid gap-3">
      <AdminFact
        label={person}
        value={
          <Link href={`/admin/personas/${request.personId}`} className="underline">
            {request.personName}
          </Link>
        }
      />
      <AdminFact label={detail} value={request.detail} />
      <AdminFact label={requestedAt} value={formatDateTime(request.createdAt)} />
      <AdminFact
        label={status}
        value={
          <Insignia background={request.status === "PENDING" ? "sky" : "paper"}>
            {request.statusLabel}
          </Insignia>
        }
      />
      {request.decidedByName ? (
        <AdminFact
          label={decidedBy}
          value={`${request.decidedByName}${request.decidedAt ? ` · ${formatDateTime(request.decidedAt)}` : ""}`}
        />
      ) : null}
      {request.reason ? <AdminFact label={t("T-1002")} value={request.reason} /> : null}
      {typeof request.payload.reason === "string" ? (
        <AdminFact label={t("T-880")} value={request.payload.reason} />
      ) : null}
      {typeof request.payload.evidence === "string" && request.payload.evidence ? (
        <AdminFact label={tList("T-2218")[2]} value={request.payload.evidence} />
      ) : null}
    </dl>
  );
}

export function RequestPanel({
  request,
  closeHref,
  returnTo,
  error,
  nextTermCode,
}: {
  request: RequestView;
  closeHref: string;
  returnTo: string;
  error: string;
  nextTermCode: string | null;
}) {
  const [approveLabel, rejectLabel] = tList("T-1001");
  return (
    <RecordPanel
      title={`${request.kindLabel} · ${request.personName}`}
      closeHref={closeHref}
      error={error}
    >
      <RequestFacts request={request} />
      {request.status === "PENDING" ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm">{approvalEffect(request, nextTermCode)}</p>
          {request.kind === "TRANSFER" && nextTermCode ? (
            <p className="text-sm text-tinta-suave">{t("T-1014", { término: nextTermCode })}</p>
          ) : null}
          <ActionForm action={decideRequestAction} className="flex flex-col gap-3">
            <AdminFormBody>
              <input type="hidden" name="requestId" value={request.id} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <input type="hidden" name="decision" value="APPROVED" />
              {request.kind === "EXCUSE" ? (
                <AdminField id={`aprobacion-motivo-${request.id}`} label={t("T-3596")}>
                  <textarea
                    id={`aprobacion-motivo-${request.id}`}
                    name="reason"
                    rows={3}
                    aria-describedby={`aprobacion-ayuda-${request.id}`}
                    className={adminFieldClass}
                  />
                  <p id={`aprobacion-ayuda-${request.id}`} className="text-sm text-tinta-suave">
                    {t("T-3597")}
                  </p>
                </AdminField>
              ) : null}
              <AdminSubmitButton type="submit" className="boton-calido self-start">
                {approveLabel}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
          <RecordForm
            action={decideRequestAction}
            hidden={{ requestId: request.id, returnTo, decision: "REJECTED" }}
            className="flex flex-col gap-3"
          >
            <TextAreaField id={`motivo-${request.id}`} label={t("T-1002")} name="reason" rows={3} />
            <AdminSubmitButton type="submit" className="boton-secundario self-start">
              {rejectLabel}
            </AdminSubmitButton>
          </RecordForm>
        </div>
      ) : (
        <p className="text-sm text-tinta-suave">{t("T-1007")}</p>
      )}
    </RecordPanel>
  );
}
