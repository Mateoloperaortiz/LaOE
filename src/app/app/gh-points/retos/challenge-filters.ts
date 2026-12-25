import type { MemberChallengeCard } from "@/modules/participation";

export const CHALLENGE_FILTER_KEYS = ["abiertos", "mios", "cerrados"] as const;

const CHALLENGE_FILTERS: Record<
  (typeof CHALLENGE_FILTER_KEYS)[number],
  readonly MemberChallengeCard["status"][]
> = {
  abiertos: ["AVAILABLE", "PENDING"],
  mios: ["PENDING", "COMPLETED", "REJECTED"],
  cerrados: ["COMPLETED", "REJECTED", "EXPIRED"],
};

/** El filtro pedido en la dirección, o los abiertos, con los retos que le tocan. */
export function filterChallenges(cards: MemberChallengeCard[], value: string | null) {
  const filter = CHALLENGE_FILTER_KEYS.find((key) => key === value) ?? "abiertos";
  return { filter, cards: cards.filter((card) => CHALLENGE_FILTERS[filter].includes(card.status)) };
}
