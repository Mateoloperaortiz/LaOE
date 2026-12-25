import { t } from "@/shared/copy";

// Qué pasó con el alta a mano (ADR-116): la action lo manda en `?alta=` y la pantalla lo dice.
const OUTCOME_CODES = { entro: "T-3214", volvio: "T-3215", "ya-estaba": "T-3216" } as const;

export type AddMemberOutcome = keyof typeof OUTCOME_CODES;

/** El aviso de un resultado del alta, o vacío si el parámetro no es uno de los tres. */
export function addMemberNotice(key: string): string {
  // `Object.hasOwn` y no `in`: `constructor` o `toString` también están «en» cualquier objeto.
  return Object.hasOwn(OUTCOME_CODES, key) ? t(OUTCOME_CODES[key as AddMemberOutcome]) : "";
}
