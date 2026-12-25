import { type RequestView, requestStatusLabel } from "@/modules/crm";
import { t } from "@/shared/copy";

/** «aprobada» o «rechazada», según el `?decidida=` con el que vuelve la acción: lo que no aprueba, rechaza. */
export function decidedWord(decision: string): string {
  return requestStatusLabel(decision === "APPROVED" ? "APPROVED" : "REJECTED").toLowerCase();
}

/** Qué va a pasar si se aprueba. */
export function approvalEffect(request: RequestView, nextTermCode: string | null): string {
  const { personName, detail } = request;
  switch (request.kind) {
    case "LEAVE":
      return t("T-1004", { nombre: personName });
    case "RESIGNATION":
      return t("T-1005", { nombre: personName });
    case "EXCUSE":
      return t("T-2217", { nombre: personName, detalle: detail });
    case "TRANSFER": {
      const [leaves = "", joins = ""] = detail
        .split(" · ")
        .map((part) => part.replace(/^[^:]*:\s*/, ""));
      return t("T-1006", {
        nombre: personName,
        término: nextTermCode ?? "",
        deja: leaves,
        entra: joins,
      });
    }
  }
}
