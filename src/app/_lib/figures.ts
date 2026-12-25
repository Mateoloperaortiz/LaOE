const DECIMAL = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const PERCENT = new Intl.NumberFormat("es-CO", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** «12,50», para los puntajes de los rankings. */
export const formatScore = (value: number) => DECIMAL.format(value);

/** «12,50 %» a partir de una fracción. */
export const formatShare = (value: number) => PERCENT.format(value);

/** «12 %» de un indicador que ya viene en porcentaje, o la raya si no hay con qué calcularlo. */
export const formatPercent = (value: number | null) => (value === null ? "—" : `${value} %`);
