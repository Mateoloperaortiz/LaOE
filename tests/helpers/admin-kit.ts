import { toCsv } from "@/shared/admin-kit/csv";
import {
  EXPORT_ROW_LIMIT,
  formDataToInput,
  formDataToValues,
  isInlineField,
  MULTI_SEPARATOR,
  resolveFilters,
  storedFormData,
  withLockedFormValues,
} from "@/shared/admin-kit/types";

/**
 * Lo que las actions, el exporte y los recursos usan del barrel del admin kit. El barrel trae
 * componentes con `next/font`, que no carga fuera de Next. Va con nombres para que knip siga viendo
 * los exports sin uso del kit (ADR-128).
 */
export const adminKit = {
  EXPORT_ROW_LIMIT,
  formDataToInput,
  formDataToValues,
  isInlineField,
  MULTI_SEPARATOR,
  resolveFilters,
  storedFormData,
  toCsv,
  withLockedFormValues,
};
