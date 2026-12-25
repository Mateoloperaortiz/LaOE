type Props = {
  caption: string;
  headings: string[];
  /** Cada fila: la condición y, por columna, los puntos que da. */
  rows: readonly (readonly [condition: string | number, ...points: number[]])[];
  className: string;
};

/** Tabla de premios de un juego: la condición a la izquierda y los puntos a la derecha. */
export function RewardTable({ caption, headings, rows, className }: Props) {
  const [conditionHeading, ...pointHeadings] = headings;
  const cell = (column: number) =>
    `py-2 text-right ${column < pointHeadings.length - 1 ? "pr-3" : ""}`;
  return (
    <table className={className}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="py-2 pr-3 text-left">
            {conditionHeading}
          </th>
          {pointHeadings.map((heading, column) => (
            <th key={heading} scope="col" className={cell(column)}>
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([condition, ...points]) => (
          <tr key={condition} className="border-t border-borde">
            <th
              scope="row"
              className={`py-2 pr-3 text-left font-normal ${typeof condition === "number" ? "tabular-nums" : ""}`}
            >
              {typeof condition === "number" ? condition.toLocaleString("es-CO") : condition}
            </th>
            {points.map((value, column) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: las columnas son fijas.
              <td key={column} className={`${cell(column)} tabular-nums`}>
                {value}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
