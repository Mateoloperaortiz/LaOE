import type { unseenBadgesFor } from "@/modules/participation";

/** Lo que el diálogo de desbloqueo necesita de cada insignia sin ver. */
export function unseenCards(items: Awaited<ReturnType<typeof unseenBadgesFor>>) {
  return items.map((item) => ({
    achievementId: item.achievement.id,
    name: item.badge.name,
    family: item.badge.family,
    level: item.badge.level,
    boosterKind: item.boosterKind,
  }));
}
