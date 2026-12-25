import { exportLimitWarning } from "@/shared/admin-kit/export-limit";
import { listNotice } from "./list-notice";

/** El aviso de que el CSV de una pantalla va a salir recortado; nada si cabe entero. */
export const exportLimitNotice = (total: number) => listNotice(exportLimitWarning(total));
