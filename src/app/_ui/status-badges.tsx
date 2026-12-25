import { CALL_ENTRY_STATUSES, type RequestView } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { tLabels } from "@/shared/copy";

// Los estados que se ven igual en Mi OE y en la Operación.

const ENTRY_COLORS = {
  APPLIED: "sky",
  ACCEPTED: "amarillo",
  WAITLISTED: "paper",
  REJECTED: "naranja",
} as const satisfies Record<(typeof CALL_ENTRY_STATUSES)[number], string>;

/** El estado de una inscripción a una convocatoria. */
export function CallEntryBadge({ status }: { status: keyof typeof ENTRY_COLORS }) {
  return (
    <Insignia background={ENTRY_COLORS[status]}>
      {tLabels("T-899", CALL_ENTRY_STATUSES)[status] ?? status}
    </Insignia>
  );
}

const REQUEST_COLORS = {
  PENDING: "sky",
  APPROVED: "amarillo",
  REJECTED: "naranja",
  WITHDRAWN: "paper",
} as const satisfies Record<RequestView["status"], string>;

/** El estado de una solicitud. */
export function RequestBadge({
  request,
}: {
  request: Pick<RequestView, "status" | "statusLabel">;
}) {
  return <Insignia background={REQUEST_COLORS[request.status]}>{request.statusLabel}</Insignia>;
}
