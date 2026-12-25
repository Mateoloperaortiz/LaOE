/** El valor que deja por debajo a esa fracción de la muestra, que viene ordenada de menor a mayor. */
export function percentile(sorted: number[], fraction: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;
}
