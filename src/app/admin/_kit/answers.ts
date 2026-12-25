import { tList } from "@/shared/copy";

/** La respuesta a un campo de formulario, como se lee en una ficha. */
export function answerText(value: unknown): string {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return tList("T-1058")[value ? 0 : 1];
  return typeof value === "string" || typeof value === "number" ? String(value) : "—";
}
