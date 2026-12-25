import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { Badge } from "@/shared/ui/Badge";
import { reservationTone, statusLabel } from "../../../admin/inventario/_ui/estado";
import { cancelReservationAction } from "../actions";
import type { Reservation } from "../member-inventory";

export function ReservationCard({ row, own }: { row: Reservation; own: boolean }) {
  return (
    <li className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4 sombra-flota">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{row.scopeLabel}</p>
        <Badge tone={reservationTone(row)}>{statusLabel(row)}</Badge>
      </div>
      <p className="text-sm text-tinta-secundaria">
        {formatDateTime(row.startsAt)} · {formatDateTime(row.endsAt)}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <dt className="text-tinta-secundaria">{t("T-4323")}</dt>
        <dd>{row.requesterName}</dd>
        <dt className="text-tinta-secundaria">{t("T-4324")}</dt>
        <dd>{row.collectorName}</dd>
      </dl>
      <ul className="flex list-none flex-col p-0 text-sm">
        {row.lines.map((line) => (
          <li key={line.id}>
            {line.quantity} × {line.itemName}
            {row.status === "OUT" && line.outstanding > 0
              ? ` · ${t("T-4377")}: ${line.outstanding}`
              : ""}
          </li>
        ))}
      </ul>
      {own && row.canCancel ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">{t("T-4325")}</summary>
          <form action={cancelReservationAction} className="mt-2 flex flex-col gap-2">
            <input type="hidden" name="reservationId" value={row.id} />
            <label className="flex flex-col gap-1 text-sm">
              <span>{t("T-4326")}</span>
              <input name="reason" maxLength={1000} className="campo min-h-11" />
            </label>
            <button type="submit" className="boton-secundario self-start">
              {t("T-4325")}
            </button>
          </form>
        </details>
      ) : null}
    </li>
  );
}
