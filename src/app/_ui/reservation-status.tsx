import type { InventoryReservationView } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { Badge } from "@/shared/ui/Badge";

type Reservation = Pick<InventoryReservationView, "status" | "overdue">;

const LABELS = {
  CONFIRMED: "T-4327",
  OUT: "T-4328",
  RETURNED: "T-4329",
  CANCELLED: "T-4330",
} as const;

/** El estado de una reserva en palabras; un préstamo vencido lo dice antes que nada (ADR-150). */
export function statusLabel(row: Reservation): string {
  return t(row.status === "OUT" && row.overdue ? "T-4331" : LABELS[row.status]);
}

/** Lo que sigue afuera de una línea en préstamo, para decirlo detrás del material. */
export function outstandingText(
  { status }: Pick<Reservation, "status">,
  { outstanding }: { outstanding: number },
): string {
  return status === "OUT" && outstanding > 0 ? ` · ${t("T-4377")}: ${outstanding}` : "";
}

function tone(row: Reservation) {
  if (row.status === "OUT") return row.overdue ? "error" : "info";
  return row.status === "CONFIRMED" ? "success" : "neutral";
}

export function ReservationBadge({
  row,
  className = "",
}: {
  row: Reservation;
  className?: string;
}) {
  return (
    <Badge tone={tone(row)} className={className}>
      {statusLabel(row)}
    </Badge>
  );
}
