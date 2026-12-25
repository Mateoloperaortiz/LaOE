import { isDownloadPending } from "@/app/_lib/download";
import type { SearchParams } from "@/app/_lib/search";
import { t } from "@/shared/copy";
import { feedback } from "./feedback";

/** Aviso de la pantalla del admin a la que se volvió por una descarga que no salió (ADR-113). */
export function DownloadNotice({ searchParams }: { searchParams: SearchParams }) {
  return feedback(isDownloadPending(searchParams) ? t("T-3211") : null);
}
