import { z } from "zod";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { optionsOf, termOptions } from "@/shared/admin-kit/options";
import type { Badge, FilterDefinition } from "@/shared/admin-kit/types";
import { tLabels, tList } from "@/shared/copy";
import {
  OCCASION_CATEGORIES,
  OCCASION_KINDS,
  OCCASION_STATUSES,
  type OccasionStatus,
} from "../domain/occasion-pure";
import { occasionApproval } from "../schema";

// Lo que comparten los recursos del admin de este módulo: etiquetas, celdas, filtros y exportes.

export const [occasionsPlural, occasionsSingular] = tList("T-562");

const kindLabels = tLabels("T-564", OCCASION_KINDS);
export const categoryLabels = tLabels("T-566", OCCASION_CATEGORIES);
export const approvalLabels = tLabels("T-567", occasionApproval.enumValues);
const statusLabels = tLabels("T-568", OCCASION_STATUSES);

export const filterLabels = tList("T-570");

export const kindOptions = optionsOf(OCCASION_KINDS, kindLabels);

export const statusOptions = optionsOf(OCCASION_STATUSES, statusLabels);

const STATUS_BADGE: Record<OccasionStatus, Badge> = {
  DRAFT: "sky",
  OPEN: "azul",
  CLOSED: "paper",
  CANCELLED: "naranja",
};

export function occasionStatusCell(status: OccasionStatus): { text: string; badge: Badge } {
  return {
    text: statusLabels[status] ?? status,
    badge: STATUS_BADGE[status],
  };
}

export async function termFilter(label: string): Promise<FilterDefinition> {
  return { key: "termId", label, options: termOptions(await listAllTerms()) };
}

// Recursos de solo lectura para los exportes CSV: check-ins, ledger, rankings y asambleas llevan
// datos personales (step-up y auditoría); las ocasiones no.

const emptySchema = z.object({});
export type Empty = z.infer<typeof emptySchema>;

/** Lo que un recurso sin formulario responde siempre igual. */
export const readOnly = {
  schema: emptySchema,
  fields: [],
  get: () => Promise.resolve(null),
  toFormValues: () => ({}),
};

/** El semestre pedido; si no viene, el vigente, y a falta de los dos el primero de la lista. */
export async function exportTerm(termId: string | undefined) {
  const terms = await listAllTerms();
  const term = terms.find((item) => item.id === termId) ?? (await getCurrentTerm()) ?? terms[0];
  return { term, terms };
}
