import { exportLimitWarning } from "@/shared/admin-kit/export-limit";
import { feedback } from "./feedback";

/** El aviso de que el CSV de una pantalla va a salir recortado; nada si cabe entero. */
export const exportLimitNotice = (total: number) => feedback(exportLimitWarning(total));
