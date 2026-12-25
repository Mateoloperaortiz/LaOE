import { formRaw } from "@/shared/lib/form-data";

// Sin dependencias de servidor: lo usan las actions y también el navegador, que con esto devuelve a los campos
// lo que la persona escribió cuando la acción no respondió (ADR-118). Vive en la raíz del módulo
// porque un componente client no importa `domain/`.

/** Lo que hace falta saber de un campo para leerlo; un `FormField` lo cumple. */
type AnswerField = { key: string; type: string };

/** El nombre con que un campo del formulario viaja en el FormData. */
export const answerFieldName = (key: string) => `f.${key}`;

/** Lee del FormData los valores de los campos tipados para validarlos. */
export function answersFromFormData(
  formData: FormData,
  fields: readonly AnswerField[],
): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const field of fields) {
    const name = answerFieldName(field.key);
    if (field.type === "MULTISELECT") {
      raw[field.key] = formData
        .getAll(name)
        .filter((item): item is string => typeof item === "string");
    } else if (field.type === "CHECKBOX") {
      raw[field.key] = formData.get(name) === "on";
    } else {
      raw[field.key] = formRaw(formData, name);
    }
  }
  return raw;
}
