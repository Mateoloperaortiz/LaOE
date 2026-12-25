export const twoDigits = (n: number) => String(n).padStart(2, "0");

/** El día según el reloj del equipo, sin pasar por UTC. */
export const civilDate = (date: Date) =>
  `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
