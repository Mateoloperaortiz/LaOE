import type { RequestView } from "@/modules/crm";
import { ResourcePanel } from "@/shared/admin-kit";
import { Campo, Dato, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { decideRequestAction } from "../actions";

// Panel de una solicitud: detalle, texto de lo que pasa al aprobar y los dos botones; rechazar pide
// el motivo que la persona va a leer.

/** Qué va a pasar si se aprueba. */
function approvalEffect(request: RequestView, nextTermCode: string | null): string {
  const { personName: nombre, detail: detalle } = request;
  switch (request.kind) {
    case "LEAVE":
      return t("T-1004", { nombre });
    case "RESIGNATION":
      return t("T-1005", { nombre });
    case "EXCUSE":
      return t("T-2217", { nombre, detalle });
    case "TRANSFER": {
      const [deja = "", entra = ""] = detalle
        .split(" · ")
        .map((part) => part.replace(/^[^:]*:\s*/, ""));
      return t("T-1006", { nombre, término: nextTermCode ?? "", deja, entra });
    }
  }
}

function RequestFacts({ request }: { request: RequestView }) {
  const [person, , detail, requestedAt, status, decidedBy] = tList("T-998");
  return (
    <dl className="grid gap-3">
      <Dato
        etiqueta={person}
        valor={
          <Link href={`/admin/personas/${request.personId}`} className="underline">
            {request.personName}
          </Link>
        }
      />
      <Dato etiqueta={detail} valor={request.detail} />
      <Dato etiqueta={requestedAt} valor={formatDateTime(request.createdAt)} />
      <Dato
        etiqueta={status}
        valor={
          <Insignia fondo={request.status === "PENDING" ? "sky" : "paper"}>
            {request.statusLabel}
          </Insignia>
        }
      />
      {request.decidedByName ? (
        <Dato
          etiqueta={decidedBy}
          valor={`${request.decidedByName}${request.decidedAt ? ` · ${formatDateTime(request.decidedAt)}` : ""}`}
        />
      ) : null}
      {request.reason ? <Dato etiqueta={t("T-1002")} valor={request.reason} /> : null}
      {typeof request.payload.reason === "string" ? (
        <Dato etiqueta={t("T-880")} valor={request.payload.reason} />
      ) : null}
      {typeof request.payload.evidence === "string" && request.payload.evidence ? (
        <Dato etiqueta={tList("T-2218")[2]} valor={request.payload.evidence} />
      ) : null}
    </dl>
  );
}

export function PanelSolicitud({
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
  const [aprobar, rechazar] = tList("T-1001");
  return (
    <ResourcePanel
      title={`${request.kindLabel} · ${request.personName}`}
      closeHref={closeHref}
      closeLabel={t("T-291")}
    >
      <ErrorNotice look="box">{error}</ErrorNotice>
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
                <Campo id={`aprobacion-motivo-${request.id}`} label={t("T-3596")}>
                  <textarea
                    id={`aprobacion-motivo-${request.id}`}
                    name="reason"
                    rows={3}
                    aria-describedby={`aprobacion-ayuda-${request.id}`}
                    className={inputClass}
                  />
                  <p id={`aprobacion-ayuda-${request.id}`} className="text-sm text-tinta-suave">
                    {t("T-3597")}
                  </p>
                </Campo>
              ) : null}
              <AdminSubmitButton type="submit" className="boton-calido self-start">
                {aprobar}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
          <ActionForm action={decideRequestAction} className="flex flex-col gap-3">
            <AdminFormBody>
              <input type="hidden" name="requestId" value={request.id} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <input type="hidden" name="decision" value="REJECTED" />
              <Campo id={`motivo-${request.id}`} label={t("T-1002")}>
                <textarea
                  id={`motivo-${request.id}`}
                  name="reason"
                  rows={3}
                  className={inputClass}
                />
              </Campo>
              <AdminSubmitButton type="submit" className="boton-secundario self-start">
                {rechazar}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        </div>
      ) : (
        <p className="text-sm text-tinta-suave">{t("T-1007")}</p>
      )}
    </ResourcePanel>
  );
}
