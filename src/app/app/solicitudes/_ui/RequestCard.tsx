import type { listRequestsByPerson } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { WithdrawRequest } from "./WithdrawRequest";

type Request = Awaited<ReturnType<typeof listRequestsByPerson>>[number];

const STATUS_BACKGROUND = {
  APPROVED: "amarillo",
  REJECTED: "naranja",
  PENDING: "sky",
  WITHDRAWN: "paper",
} as const satisfies Record<Request["status"], string>;

export function RequestCard({
  request,
  withdrawnHref,
}: {
  request: Request;
  withdrawnHref: string;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-borde bg-fondo p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{request.kindLabel}</span>
        <Insignia fondo={STATUS_BACKGROUND[request.status]}>{request.statusLabel}</Insignia>
        <time dateTime={request.createdAt.toISOString()} className="text-sm text-tinta-suave">
          {formatDateTime(request.createdAt)}
        </time>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{request.detail}</p>
      {typeof request.payload.reason === "string" ? (
        <p className="whitespace-pre-wrap break-words text-sm">
          <span className="font-semibold">{t("T-434")}: </span>
          {request.payload.reason}
        </p>
      ) : null}
      {request.status === "APPROVED" ? (
        <p className="text-sm font-semibold">
          <span className="text-tinta-suave">{t("T-895")}: </span>
          {t("T-141", { tipo: request.kindLabel })}
        </p>
      ) : null}
      {request.status === "REJECTED" ? (
        <p className="break-words text-sm font-semibold">
          <span className="text-tinta-suave">{t("T-895")}: </span>
          {t("T-142", { tipo: request.kindLabel, motivo: request.reason ?? "" })}
        </p>
      ) : null}
      {request.status === "PENDING" ? (
        <WithdrawRequest requestId={request.id} successHref={withdrawnHref} />
      ) : null}
    </li>
  );
}
