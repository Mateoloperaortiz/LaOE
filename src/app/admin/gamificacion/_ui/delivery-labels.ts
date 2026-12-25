import type { listPendingReviews } from "@/modules/participation";
import { tLabels, tList } from "@/shared/copy";

export type EvidenceFile = Awaited<ReturnType<typeof listPendingReviews>>[number]["files"][number];

const MEMBER_STATES = ["AVAILABLE", "SENT", "PENDING", "COMPLETED", "REJECTED", "EXPIRED"] as const;

/** T-2410 no nombra `ANNULLED`: una entrega anulada muestra su código (decisión abierta 75). */
export function deliveryStatusLabel(status: string): string {
  const labels: Readonly<Record<string, string>> = tLabels("T-2410", MEMBER_STATES);
  return labels[status] ?? status;
}

/** Por qué una evidencia todavía no se puede abrir, o `null` si ya está lista. */
export function evidenceUnavailableReason(file: EvidenceFile): string | null {
  const [processing, failed] = tList("T-2527");
  if (file.status === "READY") return null;
  if (file.status === "PENDING") return processing;
  return file.error ? `${failed}: ${file.error}` : failed;
}
