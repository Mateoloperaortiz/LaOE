import { CALL_ENTRY_STATUSES, type listRequestsByPerson } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { tLabels } from "@/shared/copy";

// Los estados que se ven igual en Mi OE y en la Operación.

const ENTRY_COLORS = {
  APPLIED: "sky",
  ACCEPTED: "amarillo",
  WAITLISTED: "paper",
  REJECTED: "naranja",
} as const;

/** El estado de una inscripción a una convocatoria. */
export function CallEntryBadge({ status }: { status: keyof typeof ENTRY_COLORS }) {
  return (
    <Insignia fondo={ENTRY_COLORS[status]}>
      {tLabels("T-899", CALL_ENTRY_STATUSES)[status] ?? status}
    </Insignia>
  );
}

type Request = Awaited<ReturnType<typeof listRequestsByPerson>>[number];

const REQUEST_COLORS = {
  PENDING: "sky",
  APPROVED: "amarillo",
  REJECTED: "naranja",
  WITHDRAWN: "paper",
} as const satisfies Record<Request["status"], string>;

/** El estado de una solicitud. */
export function RequestBadge({ request }: { request: Pick<Request, "status" | "statusLabel"> }) {
  return <Insignia fondo={REQUEST_COLORS[request.status]}>{request.statusLabel}</Insignia>;
}
