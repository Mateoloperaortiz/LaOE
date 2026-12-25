import { requestStatusLabel } from "@/modules/crm";

/** «aprobada» o «rechazada», según el `?decidida=` con el que vuelve la acción: lo que no aprueba, rechaza. */
export function decidedWord(decision: string): string {
  return requestStatusLabel(decision === "APPROVED" ? "APPROVED" : "REJECTED").toLowerCase();
}
