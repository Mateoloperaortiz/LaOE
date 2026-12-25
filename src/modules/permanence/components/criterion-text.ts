import {
  type CommitteeResult,
  type CriterionResult,
  type GroupStanding,
  WORK_GROUP_KINDS,
} from "@/modules/permanence";
import { t, tLabels } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";

// Las frases del desglose de permanencia: las dibujan Desglose y la pantalla de la app móvil.

const EVALUATIONS = ["PENDING", "GOOD", "INSUFFICIENT"] as const;

export function stateText(item: CommitteeResult, committee: string, closed: boolean): string {
  const values = { n: Math.round(item.remaining), umbral: item.threshold, comité: committee };
  if (closed) {
    if (item.finalState === "CUMPLE") return t("T-117", values);
    return item.finalState === "PRUEBA" ? t("T-118", values) : t("T-119", values);
  }
  if (item.total >= item.threshold) return t("T-681", values);
  if (item.state === "EN_CAMINO") return t("T-114", values);
  return item.state === "EN_RIESGO" ? t("T-115", values) : t("T-116", values);
}

/** Lo que lleva la persona en un criterio que no mide un grupo. */
export function progressText(
  detail: Exclude<CriterionResult["detail"], { type: "GROUP_EVALUATED" | "COMPOSITE" }>,
  peso: number,
  closed: boolean,
): string {
  switch (detail.type) {
    case "CHECKIN_COUNT":
    case "CHECKIN_THRESHOLD": {
      const { attended: n, upcoming } = detail;
      const next = upcoming[0];
      const m = detail.opportunities ?? upcoming.length;
      return !closed && m > 0 && next
        ? t("T-684", { n, m, fecha: formatDate(new Date(next.startsAt)) })
        : t("T-685", { n });
    }
    case "CHECKIN_RATE": {
      const { attended, held, rate, future } = detail;
      return t("T-687", { n: attended, m: held, tasa: Math.round(rate * 100), k: future });
    }
    case "LEADER_SCORE":
      return detail.value === null ? t("T-691") : t("T-690", { valor: detail.value, peso });
    case "MANUAL":
      return detail.credited === null ? t("T-693") : t("T-692", { valor: detail.credited, peso });
  }
}

/** El grupo con su evaluación y, si aplican, su equivalencia y quién falta por evaluar. */
export function groupTexts(
  group: GroupStanding,
  personNames: ReadonlyMap<string, string>,
): [string, ...string[]] {
  const { equivalentKind } = group;
  const evaluators = group.evaluatorIds.map((id) => personNames.get(id)).filter(Boolean);
  const texts: [string, ...string[]] = [
    t("T-689", {
      grupo: group.name,
      evaluacion: tLabels("T-750", EVALUATIONS)[group.evaluation] ?? "",
    }),
  ];
  if (equivalentKind) {
    const tipo = tLabels("T-725", WORK_GROUP_KINDS)[equivalentKind] ?? equivalentKind;
    texts.push(t("T-2617", { tipo }));
  }
  if (group.evaluation === "PENDING") {
    texts.push(t("T-123", { evaluador: evaluators.join(", ") || "GH" }));
  }
  return texts;
}
