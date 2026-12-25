import { requestKindLabel } from "@/modules/crm";
import { t, tList } from "@/shared/copy";

/** Los trámites que se pueden pedir, en el orden del menú; `type` es el que lleva la URL en `?tipo=`. */
export function requestMenu() {
  const [leave, resignation, transfer, excuse] = tList("T-139");
  return (
    [
      { type: "excusa", kind: "EXCUSE", title: excuse, explanation: t("T-2221") },
      { type: "licencia", kind: "LEAVE", title: leave, explanation: t("T-882") },
      { type: "cambio", kind: "TRANSFER", title: transfer, explanation: t("T-883") },
      { type: "retiro", kind: "RESIGNATION", title: resignation, explanation: t("T-143") },
    ] as const
  ).map((option) => ({ ...option, label: requestKindLabel(option.kind) }));
}

export type RequestMenuOption = ReturnType<typeof requestMenu>[number];
