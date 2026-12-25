import type { previewImpact } from "@/modules/permanence";
import { ResourcePanel } from "@/shared/admin-kit";
import { t, tList } from "@/shared/copy";

type Impact = NonNullable<Awaited<ReturnType<typeof previewImpact>>>;

/** Cómo quedaría la gente con los criterios de la tabla. */
export function ImpactPanel({ impact, closeHref }: { impact: Impact; closeHref: string }) {
  const [title, people, onTrack, atRisk, short, average] = tList("T-737");
  const figures: Array<[string, number | string]> = [
    [people, impact.people],
    [onTrack, impact.enCamino],
    [atRisk, impact.enRiesgo],
    [short, impact.noAlcanza],
    [average, `${impact.average} %`],
  ];
  return (
    <ResourcePanel title={title} closeHref={closeHref} closeLabel={t("T-291")}>
      <dl className="grid grid-cols-2 gap-4">
        {figures.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col gap-1 rounded-xl border border-borde bg-fondo p-3"
          >
            <dt className="eyebrow text-xs">{label}</dt>
            <dd className="font-display text-display-md leading-none">{value}</dd>
          </div>
        ))}
      </dl>
    </ResourcePanel>
  );
}
