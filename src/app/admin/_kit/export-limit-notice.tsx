import type { ReactNode } from "react";
import { exportLimitWarning } from "@/shared/admin-kit/export-limit";

/**
 * El aviso de que el CSV de una pantalla va a salir recortado; nada si cabe entero. Es una función y no
 * un componente porque sus pruebas buscan el aviso en el árbol de la pantalla que lo pide.
 */
export function exportLimitNotice(total: number): ReactNode {
  const warning = exportLimitWarning(total);
  return warning ? (
    <output className="admin-feedback block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 text-sm font-semibold text-oe-navy">
      {warning}
    </output>
  ) : null;
}
