export function roundToHundredths(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sumToHundredths(values: readonly number[]): number {
  return roundToHundredths(values.reduce((total, value) => total + value, 0));
}
