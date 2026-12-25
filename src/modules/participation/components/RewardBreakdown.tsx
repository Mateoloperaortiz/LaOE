import { t } from "@/shared/copy";
import type { MemberReward } from "../gamification-types";

// Desglose del premio de un reto completado (ADR-067).

export function RewardBreakdown({ reward }: { reward: MemberReward }) {
  if (reward.extra <= 0 && !reward.capped && !reward.boosterReturned) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1 text-sm">
      {reward.extra > 0 ? (
        <p className="font-semibold">{t("T-2435", { base: reward.base, extra: reward.extra })}</p>
      ) : null}
      {reward.capped ? <p className="text-tinta-suave">{t("T-2436")}</p> : null}
      {reward.boosterReturned ? <p className="text-tinta-suave">{t("T-2437")}</p> : null}
    </div>
  );
}
