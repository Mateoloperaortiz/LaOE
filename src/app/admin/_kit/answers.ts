import { tList } from "@/shared/copy";

export function answerText(value: unknown): string {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return tList("T-1058")[value ? 0 : 1];
  return typeof value === "string" || typeof value === "number" ? String(value) : "—";
}
