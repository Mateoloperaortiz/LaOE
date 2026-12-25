// Quitar acentos (ADR-122, ADR-123). Es la única escritura de ese paso, salvo la de `competition`.
// Lo que cada sitio hace después (mayúsculas, minúsculas, espacios, recorte) es suyo.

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
