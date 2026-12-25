import { isDownloadPending } from "@/app/_lib/download";
import type { SearchParams } from "@/app/_lib/search";
import { exportLimitWarning } from "@/shared/admin-kit/export-limit";
import { t } from "@/shared/copy";

/**
 * Lo que pasó o lo que hay que saber, en la franja amarilla de los listados. Es una función y no un
 * componente porque las pruebas buscan el aviso en el árbol de la pantalla.
 */
export function listNotice(text: string | null) {
  return text ? (
    <output className="admin-feedback block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 text-sm font-semibold text-oe-navy">
      {text}
    </output>
  ) : null;
}

/** El aviso de que el CSV de una pantalla va a salir recortado; nada si cabe entero. */
export const exportLimitNotice = (total: number) => listNotice(exportLimitWarning(total));

/** Aviso de la pantalla del admin a la que se volvió por una descarga que no salió (ADR-113). */
export function DownloadNotice({ searchParams }: { searchParams: SearchParams }) {
  return listNotice(isDownloadPending(searchParams) ? t("T-3211") : null);
}
