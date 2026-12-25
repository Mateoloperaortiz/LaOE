import type { FilterOption } from "./types";

/** Las opciones de un selector, con la etiqueta de cada valor. */
export function optionsOf<Value extends string>(
  values: readonly Value[],
  labels: Readonly<Record<Value, string>>,
): { value: Value; label: string }[] {
  return values.map((value) => ({ value, label: labels[value] ?? value }));
}

/** Las de una lista de registros con nombre: comités, rubros, personas. */
export function namedOptions(rows: readonly { id: string; name: string }[]): FilterOption[] {
  return rows.map((row) => ({ value: row.id, label: row.name }));
}

/** Las de los semestres, por su código. */
export function termOptions(terms: readonly { id: string; code: string }[]): FilterOption[] {
  return terms.map((term) => ({ value: term.id, label: term.code }));
}

/** Las de una lista que ya trae su rótulo: ediciones, formularios. */
export function labeledOptions(rows: readonly { id: string; label: string }[]): FilterOption[] {
  return rows.map((row) => ({ value: row.id, label: row.label }));
}

/** Las de un catálogo por código: cargos, causas de excusa. */
export function codedOptions(rows: readonly { code: string; label: string }[]): FilterOption[] {
  return rows.map((row) => ({ value: row.code, label: row.label }));
}
