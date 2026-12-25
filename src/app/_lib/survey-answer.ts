import type { OccasionSurveySummary } from "@/modules/participation";
import { tList } from "@/shared/copy";

type QuestionType = OccasionSurveySummary["questions"][number]["type"];

/** Lo que se muestra de una respuesta contada: una calificación nombra sus dos extremos. */
export function surveyAnswerLabel(type: QuestionType, value: string): string {
  if (type === "CHECKBOX") {
    const [yes, no] = tList("T-1058");
    return value === "true" ? yes : no;
  }
  if (type !== "RATING") return value;
  const [low, high] = tList("T-1102");
  if (value === "1") return `${low} ${value}`;
  return value === "5" ? `${high} ${value}` : value;
}
