/** Las pestañas del panel del operador, en el orden de sus nombres (T-2805). */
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
