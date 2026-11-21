// Montos en pesos colombianos sin decimales ("$ 2.500.000"), para los patrocinios (ADR-037 regla 6).
const pesos = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

// Presupuestos y avales financieros (ADR-210): sin centavos cuando el monto es entero y con dos
// decimales cuando los tiene ("$ 1.000.000" o "$ 1.000.000,50").
const pesosConCentavos = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  trailingZeroDisplay: "stripIfInteger",
});

export function formatMoney(amount: number): string {
  return pesos.format(amount);
}

export function formatExactMoney(amount: number): string {
  const normalized = Math.round(amount * 100) === 0 ? 0 : amount;
  return pesosConCentavos.format(normalized);
}
