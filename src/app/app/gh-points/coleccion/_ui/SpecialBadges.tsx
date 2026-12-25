import { BADGE_FAMILIES, type collectionFor } from "@/modules/participation";
import { BadgeArt } from "@/modules/participation/components/BadgeArt";
import { t, tLabels } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";

type Special = Awaited<ReturnType<typeof collectionFor>>["specials"][number];

export function SpecialBadges({ specials }: { specials: readonly Special[] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-display-md">{tLabels("T-2473", BADGE_FAMILIES).SPECIAL}</h2>
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {specials.map((item) => (
          <li
            key={item.achievement.id}
            className="flex items-start gap-4 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
          >
            <BadgeArt family="SPECIAL" level={1} unlocked className="mt-1" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-medium">{item.badge.name}</p>
              <p className="text-sm text-tinta-suave">{t("T-2501", { origen: item.origin })}</p>
              <p className="text-sm text-tinta-suave">
                {t("T-2485", {
                  fecha: formatDate(item.achievement.unlockedAt),
                  origen: item.origin,
                })}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
