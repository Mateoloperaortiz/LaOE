// Puntos de The Games sin I/O (ADR-089): el navegador manda el desenlace y el servidor calcula los
// puntos según el tipo de base. No son GH Points ni tocan `point_entry`.

export const BASE_KINDS = ["NORMAL", "MACRO"] as const;
export type BaseKind = (typeof BASE_KINDS)[number];

export const OUTCOMES = ["A_WIN", "B_WIN", "DRAW"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Confirmado por la OE el 2026-09-23: las bases de inflables son macro. */
export const POINTS: Record<BaseKind, { win: number; draw: number; loss: number }> = {
  NORMAL: { win: 1000, draw: 500, loss: 0 },
  MACRO: { win: 2000, draw: 1000, loss: 0 },
};

/** Sin poderes, el oficial es el de la cancha (ADR-098). `listStandings` hace lo mismo en SQL: cambian
 *  juntos. */
export function officialOutcomeOf(result: {
  outcome: Outcome;
  officialOutcome: Outcome | null;
}): Outcome {
  return result.officialOutcome ?? result.outcome;
}

/** Los puntos de cada lado de un enfrentamiento. */
export function pointsFor(kind: BaseKind, outcome: Outcome): { a: number; b: number } {
  const table = POINTS[kind];
  if (outcome === "A_WIN") return { a: table.win, b: table.loss };
  if (outcome === "B_WIN") return { a: table.loss, b: table.win };
  return { a: table.draw, b: table.draw };
}
