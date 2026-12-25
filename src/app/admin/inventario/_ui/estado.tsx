import { t } from "@/shared/copy";
import { Badge } from "@/shared/ui/Badge";

type Reservation = {
  status: "CONFIRMED" | "OUT" | "RETURNED" | "CANCELLED";
  overdue: boolean;
};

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

function tone(row: Reservation) {
  if (row.status === "OUT") return row.overdue ? "error" : "info";
  return row.status === "CONFIRMED" ? "exito" : "neutral";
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
