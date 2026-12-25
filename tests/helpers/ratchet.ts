import { readdirSync, readFileSync } from "node:fs";
import { expect } from "vitest";
import type { TextFile } from "../../scripts/lib/ts-source";

// El andamio de los trinquetes de `tests/unit`: las pruebas que leen el código, cuentan lo que una
// regla no admite y lo comparan con una lista de excepciones. Una excepción que sobra también las
// pone en rojo (ADR-124, ADR-129).

export type { TextFile };

const CODE_FILE = /\.[cm]?[jt]sx?$/;

/** Sin lo que escribe un guión (`textos.generated.ts`). */
export const HAND_WRITTEN = /(?<!\.generated)\.[cm]?[jt]sx?$/;

/** Una razón en una frase: empieza con mayúscula, va en un renglón, pasa de cuarenta letras y termina en punto. */
const SENTENCE = /^\p{Lu}[^\n]{40,}\.$/u;

/** Las rutas van desde la raíz y en orden. */
export function sourcePaths(dir: string, pattern: RegExp = CODE_FILE): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => pattern.test(file))
    .sort()
    .map((file) => `${dir}/${file}`);
}

export function sourceFiles(dir: string, pattern: RegExp = CODE_FILE): TextFile[] {
  return sourcePaths(dir, pattern).map((path) => ({ path, text: readFileSync(path, "utf8") }));
}

/**
 * Todo `tests/` menos la fábrica, que es la que siembra, y las unitarias, que no tocan la base y traen
 * código de muestra en sus cadenas.
 */
export function databaseTestFiles(): TextFile[] {
  return sourceFiles("tests").filter(({ path }) => !/^tests\/(factories|unit)\//.test(path));
}

export function countByKey<T>(
  items: readonly T[],
  key: (item: T) => string,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const name = key(item);
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
}

/** Para el trinquete que mira si algo está, no cuántas veces. */
export function presence(keys: Iterable<string>): Record<string, number> {
  return Object.fromEntries([...new Set(keys)].map((key) => [key, 1]));
}

/**
 * `unlisted` es lo que hay de más sobre lo que la lista admite, y `stale` lo que la lista admite y
 * ya no está. Una clave con dos hallazgos y una excepción por uno sale en `unlisted`; al revés, en
 * `stale`.
 */
export function driftByKey(
  found: Record<string, number>,
  listed: Record<string, number>,
): { unlisted: string[]; stale: string[] } {
  const more = (a: Record<string, number>, b: Record<string, number>) =>
    Object.keys(a)
      .filter((key) => (a[key] ?? 0) > (b[key] ?? 0))
      .sort();
  return { unlisted: more(found, listed), stale: more(listed, found) };
}

export function expectReasonedOnce<T extends { reason: string }>(
  exceptions: readonly T[],
  key: (exception: T) => string,
): void {
  expect(new Set(exceptions.map(key)).size).toBe(exceptions.length);
  for (const exception of exceptions) {
    expect(exception.reason, key(exception)).toMatch(SENTENCE);
  }
}
