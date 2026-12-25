import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import type { CheckIn } from "../view";

export function BoosterField({
  checkIn: { selectable, targeted, boosterName, selectorLabels },
  error,
}: {
  checkIn: CheckIn;
  error: string | null;
}) {
  const [none, option] = selectorLabels;
  return (
    <label className="flex flex-col gap-1 text-base font-semibold">
      <span>{t("T-2452")}</span>
      <select
        name="boosterId"
        defaultValue={targeted?.id ?? ""}
        aria-describedby={error ? "booster-error" : undefined}
        className="px-4 py-3"
      >
        <option value="">{none}</option>
        {selectable.map((item) => (
          <option key={item.id} value={item.id}>
            {option
              .replace("{booster}", boosterName(item.kind))
              .replace("{fecha}", formatDate(item.expiresAt))}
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
