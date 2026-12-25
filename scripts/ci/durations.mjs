export const compareNames = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** La mediana de una lista en cualquier orden, o `null` si está vacía. */
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return null;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export const roundToTenth = (seconds) => Math.round(seconds * 10) / 10;

/** Segundos por archivo como se guardan en los `*-durations.json`: por nombre y con un decimal. */
export const durationFiles = (entries) =>
  Object.fromEntries(
    [...entries]
      .sort(([a], [b]) => compareNames(a, b))
      .map(([file, seconds]) => [file, roundToTenth(seconds)]),
  );

/** La mediana de cada archivo entre varias mediciones; uno que falte en alguna usa las que tenga. */
export function medianByFile(measurements) {
  const samples = new Map();
  for (const [file, seconds] of measurements.flatMap(Object.entries)) {
    samples.set(file, [...(samples.get(file) ?? []), seconds]);
  }
  return durationFiles([...samples].map(([file, values]) => [file, median(values)]));
}
