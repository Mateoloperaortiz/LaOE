// Quitar acentos (ADR-122, ADR-123): descomponer el texto (NFD) y sacarle las marcas. Es la única
// escritura de ese paso fuera de `competition`, que queda quieto. Lo que cada sitio hace después
// (mayúsculas, minúsculas, espacios, recorte) es suyo y sigue en él.

/**
 * Lo que Unicode clasifica como marca, también fuera del bloque de los acentos del español. Un
 * acento suelto (´, `, ^, ¨) no es una marca y se queda. Es un solo conjunto para todos los sitios
 * (`tests/unit/accent-stripping.test.ts`).
 */
const MARKS = /\p{M}/gu;

/** El texto descompuesto y sin sus marcas: á, ñ y ü salen a, n y u. */
export function stripAccents(value: string): string {
  return value.normalize("NFD").replace(MARKS, "");
}
