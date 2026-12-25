import { monthName, type RecognitionView } from "@/modules/crm";
import { t } from "@/shared/copy";

/** «Destacado de agosto»: solo los reconocimientos ya publicados en la cartelera. */
export function recognitionBadges(recognitions: RecognitionView[] = []): string[] {
  return recognitions
    .filter((item) => item.announcementId !== null && item.kind === "MEMBER_OF_MONTH")
    .map((item) => t("T-703", { mes: monthName(item.month) }));
}
