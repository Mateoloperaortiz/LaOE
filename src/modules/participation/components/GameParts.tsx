import { type ClientCopyCode, t } from "@/shared/copy/client";

type RewardTableProps = {
  caption: string;
  headings: string[];
  /** Cada fila: la condición y, por columna, los puntos que da. */
  rows: readonly (readonly [condition: string | number, ...points: number[]])[];
  className: string;
};

/** Tabla de premios de un juego: la condición a la izquierda y los puntos a la derecha. */
export function RewardTable({ caption, headings, rows, className }: RewardTableProps) {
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

type HeaderProps = { titleId: string; title: string; description: string };

export function GameHeader({ titleId, title, description }: HeaderProps) {
  return (
    <header className="flex flex-col gap-2">
      <h2 id={titleId} className="text-display-md">
        {title}
      </h2>
      <p className="max-w-prose text-sm text-tinta-suave">{description}</p>
    </header>
  );
}

type RulesProps = Pick<RewardTableProps, "headings" | "rows"> & {
  title: string;
  /** Cómo se juega. */
  howTo: string;
  /** Qué premia la casa. */
  prize: string;
};

/** «Cómo se juega» plegado, con la tabla de premios al final. */
export function GameRules({ title, howTo, prize, headings, rows }: RulesProps) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <p className="mt-2 max-w-prose text-tinta-suave">{howTo}</p>
      <p className="mt-3 max-w-prose font-semibold">{prize}</p>
      <RewardTable
        caption={title}
        headings={headings}
        rows={rows}
        className="mt-3 w-full max-w-prose"
      />
    </details>
  );
}

type Answer = { label: string | undefined; onClick: () => void; disabled?: boolean };
type QuestionProps = { text: string; primary: Answer; secondary: Answer };

/** Una pregunta sobre la partida con sus dos salidas. */
export function GameQuestion({ text, primary, secondary }: QuestionProps) {
  return (
    <>
      <p className="w-full text-sm">{text}</p>
      <button
        type="button"
        onClick={primary.onClick}
        disabled={primary.disabled}
        className="boton-primario"
      >
        {primary.label}
      </button>
      <button
        type="button"
        onClick={secondary.onClick}
        disabled={secondary.disabled}
        className="boton-secundario"
      >
        {secondary.label}
      </button>
    </>
  );
}

type UnavailableProps<Reason extends string> = {
  availability: Reason | "AVAILABLE";
  copy: Record<NoInfer<Reason>, ClientCopyCode>;
};

/** Por qué hoy no se puede jugar. */
export function Unavailable<Reason extends string>({
  availability,
  copy,
}: UnavailableProps<Reason>) {
  return availability === "AVAILABLE" ? null : <p className="text-sm">{t(copy[availability])}</p>;
}
