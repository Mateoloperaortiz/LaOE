import type { CheckIn } from "@/app/_reads/check-in";
import { boosterName, boosterOptions } from "@/modules/participation";
import { t } from "@/shared/copy";

export function BoosterField({
  checkIn: { selectable, targeted },
  error,
}: {
  checkIn: CheckIn;
  error: string | null;
}) {
  return (
    <label className="flex flex-col gap-1 text-base font-semibold">
      <span>{t("T-2452")}</span>
      <select
        name="boosterId"
        defaultValue={targeted?.id ?? ""}
        aria-describedby={error ? "booster-error" : undefined}
        className="px-4 py-3"
      >
        {boosterOptions(selectable).map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {targeted ? (
        <span className="text-sm font-normal">
          {t("T-2462", { booster: boosterName(targeted.kind) })}
        </span>
      ) : null}
      {error ? (
        <span id="booster-error" role="alert" className="text-sm font-normal">
          {error}
        </span>
      ) : null}
    </label>
  );
}
