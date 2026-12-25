/** Lo que devuelve la acción del bono cuando no lo guarda; `refresh` pide volver a leer lo que falta. */
export type BonusState = { error: string; refresh?: boolean } | null;

export function parseBonusTotal(raw: string): number {
  const total = raw.trim();
  return /^\d+(?:[.,]\d{1,2})?$/.test(total) ? Number(total.replace(",", ".")) : Number.NaN;
}
