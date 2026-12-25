import { answerFieldName, answersFromFormData, type FormField } from "@/modules/forms";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { dots, type MobileField } from "./model";

const fieldTypes: Record<FormField["type"], MobileField["type"]> = {
  TEXT: "text",
  TEXTAREA: "multiline",
  EMAIL: "email",
  PHONE: "phone",
  DATE: "date",
  CHECKBOX: "checkbox",
  SELECT: "select",
  MULTISELECT: "multiselect",
  RATING: "select",
};

export function nativeFields(fields: FormField[]): MobileField[] {
  return fields.map((field) => {
    const result: MobileField = {
      name: answerFieldName(field.key),
      label: field.label,
      type: fieldTypes[field.type],
      required: field.required,
    };
    if (field.help) result.help = field.help;
    if (field.options) result.options = field.options.map((label) => ({ label, value: label }));
    if (field.type === "RATING") {
      const [low, high] = tList("T-1102");
      result.options = ["1", "2", "3", "4", "5"].map((value) => ({
        value,
        label: dots(value, value === "1" && low, value === "5" && high),
      }));
    }
    return result;
  });
}

export function nativeFormData(values: Record<string, string>, multiFields: string[]) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (!multiFields.includes(key)) {
      data.set(key, value);
      continue;
    }
    let options: unknown;
    try {
      options = JSON.parse(value);
    } catch {
      throw new DomainError(t("T-856"));
    }
    if (
      !Array.isArray(options) ||
      options.length > 100 ||
      !options.every((item) => typeof item === "string")
    )
      throw new DomainError(t("T-856"));
    for (const option of options) data.append(key, option);
  }
  return data;
}

export function nativeAnswers(values: Record<string, string>, fields: FormField[]) {
  const multi = fields
    .filter((field) => field.type === "MULTISELECT")
    .map((field) => answerFieldName(field.key));
  return answersFromFormData(nativeFormData(values, multi), fields);
}
