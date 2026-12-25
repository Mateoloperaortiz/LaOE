import { createHash } from "node:crypto";
import type { FormField } from "@/modules/forms";

// Agregados de la encuesta tras la ocasión sin I/O (ADR-038): distribución y promedio de las
// calificaciones, conteos de las selecciones y casillas, y los textos libres solo con 3 o más
// respuestas, ordenados por un hash del texto para que el orden no delate a nadie.

export const SURVEY_TEXT_MIN = 3;

interface QuestionSummary {
  key: string;
  label: string;
  type: FormField["type"];
  /** Solo en calificaciones: promedio con dos decimales, o null sin respuestas. */
  average: number | null;
  /** Calificaciones (1 a 5), selecciones y casillas ("true" y "false"): cuántas veces salió cada valor. */
  distribution: Array<{ value: string; count: number }>;
  /** Textos libres, o null cuando hay menos de `SURVEY_TEXT_MIN` respuestas. */
  texts: string[] | null;
}

export interface SurveySummary {
  answered: number;
  questions: QuestionSummary[];
}

function textOrder(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

export const roundTo2 = (value: number) => Math.round(value * 100) / 100;

function ratingSummary(
  values: readonly unknown[],
): Pick<QuestionSummary, "average" | "distribution"> {
  const ratings = values
    .map((value) => (typeof value === "number" ? value : Number.parseInt(String(value), 10)))
    .filter((value) => Number.isInteger(value) && value >= 1 && value <= 5);
  const sum = ratings.reduce((total, value) => total + value, 0);
  return {
    average: ratings.length > 0 ? roundTo2(sum / ratings.length) : null,
    distribution: [1, 2, 3, 4, 5].map((value) => ({
      value: String(value),
      count: ratings.filter((rating) => rating === value).length,
    })),
  };
}

/** Lo que cada tipo de pregunta agrega sobre el resumen vacío. */
function valuesSummary(
  field: FormField,
  values: readonly unknown[],
  answered: number,
): Partial<QuestionSummary> {
  switch (field.type) {
    case "RATING":
      return ratingSummary(values);
    case "SELECT":
    case "MULTISELECT": {
      const chosen = values.flatMap((value) =>
        Array.isArray(value) ? value.map(String) : [String(value)],
      );
      return {
        distribution: (field.options ?? []).map((option) => ({
          value: option,
          count: chosen.filter((item) => item === option).length,
        })),
      };
    }
    case "CHECKBOX": {
      const yes = values.filter((value) => value === true).length;
      return {
        distribution: [
          { value: "true", count: yes },
          { value: "false", count: values.length - yes },
        ],
      };
    }
    default: {
      if (answered < SURVEY_TEXT_MIN) return {};
      const texts = values.map((value) => String(value).trim()).filter((value) => value.length > 0);
      return { texts: texts.sort((a, b) => textOrder(a).localeCompare(textOrder(b))) };
    }
  }
}

export function summarizeAnswers(
  fields: readonly FormField[],
  answers: readonly Record<string, unknown>[],
): SurveySummary {
  const questions = fields.map((field): QuestionSummary => {
    const values = answers.map((row) => row[field.key]).filter((value) => value !== undefined);
    return {
      key: field.key,
      label: field.label,
      type: field.type,
      average: null,
      distribution: [],
      texts: null,
      ...valuesSummary(field, values, answers.length),
    };
  });
  return { answered: answers.length, questions };
}
