/** En el orden de T-2805. */
export const AREAS = [
  "resumen",
  "equipos",
  "bases",
  "personal",
  "rotaciones",
  "resultados",
  "posiciones",
  "extras",
  "anuncios",
  "apuestas",
  "poderes",
  "seguimiento",
] as const;
export type Area = (typeof AREAS)[number];
