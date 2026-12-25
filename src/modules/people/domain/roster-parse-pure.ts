import { stripAccents } from "@/shared/lib/accents";

export function normalizeText(raw: string): string {
  return stripAccents(raw).replace(/\s+/g, " ").trim().toLowerCase();
}

const TERM_CODE = /^(\d{4})\s*-\s*([12])$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LATIN_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** `2024-2`, `2024 - 2`, `2024-08-15` o `15/08/2024` → `2024-2`; null si no se entiende. */
export function parseEntryTerm(raw: string): string | null {
  const value = raw.trim().toUpperCase().replace("II", "2").replace("I", "1");
  const code = value.match(TERM_CODE);
  if (code) {
    return `${code[1]}-${code[2]}`;
  }
  const iso = value.match(ISO_DATE);
  if (iso) {
    return `${iso[1]}-${Number(iso[2]) <= 6 ? 1 : 2}`;
  }
  const latin = value.match(LATIN_DATE);
  if (latin) {
    return `${latin[3]}-${Number(latin[2]) <= 6 ? 1 : 2}`;
  }
  return null;
}

export type RosterStatus = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";

const STATUS_WORDS: Record<string, { status: RosterStatus; probation: boolean }> = {
  activo: { status: "ACTIVE", probation: false },
  activa: { status: "ACTIVE", probation: false },
  nuevo: { status: "ACTIVE", probation: false },
  nueva: { status: "ACTIVE", probation: false },
  junta: { status: "ACTIVE", probation: false },
  licencia: { status: "ON_LEAVE", probation: false },
  "en licencia": { status: "ON_LEAVE", probation: false },
  practica: { status: "ON_LEAVE", probation: false },
  intercambio: { status: "ON_LEAVE", probation: false },
  honorario: { status: "HONORARY", probation: false },
  honoraria: { status: "HONORARY", probation: false },
  retirado: { status: "INACTIVE", probation: false },
  retirada: { status: "INACTIVE", probation: false },
  prueba: { status: "ACTIVE", probation: true },
  "en prueba": { status: "ACTIVE", probation: true },
  "periodo de prueba": { status: "ACTIVE", probation: true },
};

export function parseStatus(raw: string): { status: RosterStatus; probation: boolean } | null {
  return STATUS_WORDS[normalizeText(raw)] ?? null;
}

export function splitList(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Cuántas veces aparece cada valor. */
export function tally(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** Coeficiente de Dice sobre bigramas: sugerencia de sigla parecida. */
export function similarity(a: string, b: string): number {
  const normalizedA = normalizeText(a);
  const normalizedB = normalizeText(b);
  if (normalizedA === normalizedB) {
    return 1;
  }
  if (normalizedA.length < 2 || normalizedB.length < 2) {
    return 0;
  }
  const bigrams = (value: string) =>
    tally(Array.from({ length: value.length - 1 }, (_, i) => value.slice(i, i + 2)));
  const left = bigrams(normalizedA);
  const right = bigrams(normalizedB);
  let shared = 0;
  for (const [key, n] of left) {
    shared += Math.min(n, right.get(key) ?? 0);
  }
  return (2 * shared) / (normalizedA.length - 1 + (normalizedB.length - 1));
}
