import "server-only";
import { ASSEMBLY_POLL_STATUSES } from "@/modules/participation";
import { t, tLabels } from "@/shared/copy";

/** Los textos de `LivePolls` que comparten la consola, el celular de quien vota y el proyector. */
export function pollLabels() {
  return {
    statuses: { ...tLabels("T-4999", ASSEMBLY_POLL_STATUSES) },
    votes: t("T-5000"),
    secret: t("T-5001"),
  };
}
