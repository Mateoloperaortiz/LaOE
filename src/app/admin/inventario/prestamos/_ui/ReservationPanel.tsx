import { randomUUID } from "node:crypto";
import type { listReservations } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { Field, TextInput } from "@/shared/ui/Field";
import { reservationTone, statusLabel } from "../../_ui/estado";
import { ReasonField, UnitCheckboxes } from "../../_ui/fields";
import { INVENTORY_PATHS } from "../../_ui/tabs";
import { cancelReservationAction, writeOffAction } from "../../actions";

type Reservation = Awaited<ReturnType<typeof listReservations>>[number];

export function ReservationPanel({ reservation }: { reservation: Reservation }) {
  const pending =
    reservation.status === "OUT" ? reservation.lines.filter((line) => line.outstanding > 0) : [];
  return (
    <DetailPanel
      title={reservation.scopeLabel}
      eyebrow={
        <Badge tone={reservationTone(reservation)} className="whitespace-nowrap">
          {statusLabel(reservation)}
        </Badge>
      }
      closeHref={INVENTORY_PATHS.prestamos}
      closeLabel={t("T-4407")}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-tinta-secundaria">{t("T-4323")}</dt>
        <dd>{reservation.requesterName}</dd>
        <dt className="text-tinta-secundaria">{t("T-4324")}</dt>
        <dd>{reservation.collectorName}</dd>
        <dt className="text-tinta-secundaria">{t("T-4305")}</dt>
        <dd>{formatDateTime(reservation.startsAt)}</dd>
        <dt className="text-tinta-secundaria">{t("T-4306")}</dt>
        <dd>{formatDateTime(reservation.endsAt)}</dd>
      </dl>
      <ul className="flex list-none flex-col gap-1 p-0 text-sm">
        {reservation.lines.map((line) => (
          <li key={line.id}>
            {line.quantity} × {line.itemName}
            {reservation.status === "OUT" && line.outstanding > 0
              ? ` · ${t("T-4377")}: ${line.outstanding}`
              : ""}
          </li>
        ))}
      </ul>
      {reservation.conflicted ? <p className="text-sm text-error">{t("T-4502")}</p> : null}
      {reservation.canCancel ? (
        <form action={cancelReservationAction} className="flex flex-col gap-3">
          <input type="hidden" name="reservationId" value={reservation.id} />
          <ReasonField id="cancelar-motivo" />
          <Button type="submit" variant="secundaria" area="operacion" className="self-start">
            {t("T-4325")}
          </Button>
        </form>
      ) : null}
      {pending.map((line) => (
        <WriteOffForm key={line.id} reservationId={reservation.id} line={line} />
      ))}
    </DetailPanel>
  );
}

function WriteOffForm({
  reservationId,
  line,
}: {
  reservationId: string;
  line: Reservation["lines"][number];
}) {
  return (
    <form action={writeOffAction} className="flex flex-col gap-3">
      <input type="hidden" name="reservationId" value={reservationId} />
      <input type="hidden" name="requestId" value={randomUUID()} />
      <input type="hidden" name="lineId" value={line.id} />
      <input type="hidden" name="mode" value={line.mode} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">
          {t("T-4401")} · {line.itemName}
        </legend>
        {line.mode === "UNIT" ? (
          <UnitCheckboxes units={line.units} />
        ) : (
          <Field id={`perdida-${line.id}`} label={t("T-4313")}>
            <TextInput
              id={`perdida-${line.id}`}
              name="quantity"
              type="number"
              min="1"
              max={line.outstanding}
              step="1"
              required
            />
          </Field>
        )}
      </fieldset>
      <ReasonField id={`perdida-${line.id}-motivo`} />
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {t("T-4401")}
      </Button>
    </form>
  );
}
