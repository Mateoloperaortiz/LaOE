/** Las filas agrupadas por su clave, en el orden en que llegan; `toValue` dice qué guardar de cada una. */
export function groupBy<Row>(rows: Iterable<Row>, keyOf: (row: Row) => string): Map<string, Row[]>;
export function groupBy<Row, Value>(
  rows: Iterable<Row>,
  keyOf: (row: Row) => string,
  toValue: (row: Row) => Value,
): Map<string, Value[]>;
export function groupBy<Row>(
  rows: Iterable<Row>,
  keyOf: (row: Row) => string,
  toValue: (row: Row) => unknown = (row) => row,
): Map<string, unknown[]> {
  const groups = new Map<string, unknown[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(toValue(row));
    else groups.set(key, [toValue(row)]);
  }
  return groups;
}
