import { t } from "@/shared/copy";

// La action manda el resultado del alta a mano en `?alta=` (ADR-116).
const OUTCOME_CODES = { entro: "T-3214", volvio: "T-3215", "ya-estaba": "T-3216" } as const;

export type AddMemberOutcome = keyof typeof OUTCOME_CODES;

/** Vacío si el parámetro no es uno de los tres. */
export function addMemberNotice(key: string): string {
  // `Object.hasOwn` y no `in`: `constructor` o `toString` también están «en» cualquier objeto.
  return Object.hasOwn(OUTCOME_CODES, key) ? t(OUTCOME_CODES[key as AddMemberOutcome]) : "";
}
