export const HREFS = [
  "/app/gh-points",
  "/app/gh-points/retos",
  "/app/gh-points/boosters",
  "/app/gh-points/coleccion",
] as const;

const CHALLENGE_FILTERS = {
  abiertos: ["AVAILABLE", "PENDING"],
  mios: ["PENDING", "COMPLETED", "REJECTED"],
  cerrados: ["COMPLETED", "REJECTED", "EXPIRED"],
};
export const CHALLENGE_FILTER_KEYS = ["abiertos", "mios", "cerrados"] as const;

/** El filtro pedido en la dirección, o los abiertos, con los retos que le tocan. */
export function filterChallenges<Card extends { status: string }>(
  cards: Card[],
  value: string | null,
) {
  const filter = CHALLENGE_FILTER_KEYS.find((key) => key === value) ?? "abiertos";
  return { filter, cards: cards.filter((card) => CHALLENGE_FILTERS[filter].includes(card.status)) };
}

export const BOARDS = ["nuevos", "veteranos", "comites"] as const;
