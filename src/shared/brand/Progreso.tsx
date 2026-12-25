type Props = {
  /** Lo alcanzado, en la misma unidad que el máximo. */
  value: number;
  maximum: number;
  /** Marca del umbral (por ejemplo, el 60 % de permanencia); opcional. */
  threshold?: number | undefined;
  /** Nombre accesible de la barra (qué mide): el criterio o el comité. */
  name: string;
  /** Texto accesible del valor ("45 de 60 por ciento"); si falta, "45 de 60". */
  valueText?: string | undefined;
  className?: string | undefined;
};

// Barra de progreso de la marca: relleno azul, amarillo al alcanzar el umbral y nunca rojo, con una
// marca vertical en el umbral.
export function ProgressBar({ value, maximum, threshold, name, valueText, className = "" }: Props) {
  const max = maximum > 0 ? maximum : 1;
  const fillPercent = Math.max(0, Math.min(100, (value / max) * 100));
  const thresholdPercent =
    threshold === undefined ? null : Math.max(0, Math.min(100, (threshold / max) * 100));
  const reached = threshold !== undefined && value >= threshold;
  return (
    <div
      role="progressbar"
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={Math.round(maximum)}
      aria-valuenow={Math.round(value)}
      aria-valuetext={valueText ?? `${Math.round(value)} de ${Math.round(maximum)}`}
      className={`relative h-3 w-full overflow-hidden rounded-full bg-borde ${className}`}
    >
      <div
        className={`h-full rounded-full ${reached ? "bg-oe-yellow" : "bg-oe-blue"}`}
        style={{ width: `${fillPercent}%` }}
      />
      {thresholdPercent !== null ? (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 w-0.5 bg-tinta"
          style={{ left: `calc(${thresholdPercent}% - 1px)` }}
        />
      ) : null}
    </div>
  );
}
