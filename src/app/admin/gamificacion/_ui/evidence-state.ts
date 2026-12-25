import type { listPendingReviews } from "@/modules/participation";
import { tList } from "@/shared/copy";

type EvidenceFile = Awaited<ReturnType<typeof listPendingReviews>>[number]["files"][number];

/** Por qué una evidencia todavía no se puede abrir, o `null` si ya está lista. */
export function evidenceState(file: EvidenceFile): string | null {
  const [processing, failed] = tList("T-2527");
  if (file.status === "READY") return null;
  if (file.status === "PENDING") return processing;
  return file.error ? `${failed}: ${file.error}` : failed;
}
