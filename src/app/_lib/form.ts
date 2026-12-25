import { redirect } from "next/navigation";
import { z } from "zod";
import type { BoardDecision } from "@/modules/people";
import { formRaw } from "@/shared/lib/form-data";
import { isRecordId } from "@/shared/lib/record-id";

// Lectura de FormData en las server actions (ADR-082).

/** Campo de texto recortado; ausente o archivo cuenta como vacío. */
export function formText(formData: FormData, name: string): string {
  return formRaw(formData, name).trim();
}

export { formRaw };

/** Campo recortado, o `undefined` si quedó vacío: para opcionales que Zod no debe ver como `""`. */
export function formOptional(formData: FormData, name: string): string | undefined {
  return formText(formData, name) || undefined;
}

/** Una casilla marcada: el navegador solo manda las que lo están. */
export function formChecked(formData: FormData, name: string): boolean {
  return formData.get(name) === "on";
}

/** Los valores de un campo que se repite, sin los vacíos: casillas o selección múltiple de ids. */
export function formIds(formData: FormData, name: string): string[] {
  return formData
    .getAll(name)
    .filter((value): value is string => typeof value === "string" && value !== "");
}

/** Las líneas de un campo de varias, recortadas y sin las vacías. */
export function formLines(formData: FormData, name: string): string[] {
  return formRaw(formData, name)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Lo que decide un cargo sobre un aval, con su nota. */
export function formDecision(formData: FormData): BoardDecision {
  return {
    decision: z.enum(["APPROVED", "REJECTED"]).parse(formText(formData, "decision")),
    note: formText(formData, "note"),
  };
}

/** Un id o un slug que llega de la ruta o de un campo oculto. */
export const idSchema = z.string().regex(/^[a-z0-9-]+$/);

/** Un id que generó la app, sin guiones; el largo lo exige `generatedIdSchema`. */
export const cuidSchema = z.string().regex(/^[a-z0-9]+$/);

/** El id de un registro; si no tiene la forma de uno, vuelve a `back`. */
export function formRecordId(formData: FormData, name: string, back: string): string {
  const id = formText(formData, name);
  return isRecordId(id) ? id : redirect(back);
}
