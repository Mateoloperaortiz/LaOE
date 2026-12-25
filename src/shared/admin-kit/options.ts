import type { FilterOption } from "./types";

export function optionsOf<Value extends string>(
  values: readonly Value[],
  labels: Readonly<Record<Value, string>>,
): { value: Value; label: string }[] {
  return values.map((value) => ({ value, label: labels[value] ?? value }));
}

export function namedOptions(rows: readonly { id: string; name: string }[]): FilterOption[] {
  return rows.map((row) => ({ value: row.id, label: row.name }));
}

export function termOptions(terms: readonly { id: string; code: string }[]): FilterOption[] {
  return terms.map((term) => ({ value: term.id, label: term.code }));
}

export function labeledOptions(rows: readonly { id: string; label: string }[]): FilterOption[] {
  return rows.map((row) => ({ value: row.id, label: row.label }));
}

export function codedOptions(rows: readonly { code: string; label: string }[]): FilterOption[] {
  return rows.map((row) => ({ value: row.code, label: row.label }));
}
