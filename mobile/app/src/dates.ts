export const pad = (n: number) => String(n).padStart(2, "0");

/** El día según el reloj del equipo, sin pasar por UTC. */
export const civilDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
