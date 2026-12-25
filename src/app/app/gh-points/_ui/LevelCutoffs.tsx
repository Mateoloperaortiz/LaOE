import { pointLevelLabel } from "@/app/_lib/point-labels";
import { t } from "@/shared/copy";

/** Desde cuántos puntos empieza cada nivel. */
export function LevelCutoffs({ cutoffs }: { cutoffs: readonly number[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t("T-3435")}</summary>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
        {cutoffs.map((cutoff, index) => (
          <div key={cutoff}>
            <dt className="font-semibold">{pointLevelLabel(index)}</dt>
            <dd className="text-tinta-suave">{t("T-3436", { n: cutoff })}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
