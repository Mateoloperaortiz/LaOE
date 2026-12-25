import { type CopyCode, t } from "@/shared/copy";
import type { PresencePauseReason, PresenceStreak } from "../presence-types";

const pauseReasonTexts = {
  LATE_PUBLICATION: "T-3470",
  SHORT_NOTICE: "T-3476",
  ON_LEAVE: "T-3471",
  EXCUSED: "T-3472",
  NO_RECORDED_ACTIVITIES: "T-3473",
  INSUFFICIENT_HISTORY: "T-3474",
} as const satisfies Record<PresencePauseReason, CopyCode>;

const weekTexts = {
  COMPLETED: "T-3443",
  PENDING: "T-3444",
  PAUSED: "T-3445",
  MISSED: "T-3446",
} as const;

export type VisibleStreak = Omit<PresenceStreak, "weekKey" | "weeks">;

/** Lo que se dice de la racha; `unavailable`, mientras no haya racha que mostrar. */
export function presenceTexts(streak: VisibleStreak) {
  const weeks = (n: number) => t(n === 1 ? "T-3456" : "T-3442", { n });
  const { recognitionAvailable, launched, weekStatus, weekPauseReasons: reasons } = streak;
  return {
    unavailable:
      recognitionAvailable && launched ? null : t(recognitionAvailable ? "T-3462" : "T-3469"),
    current: weeks(streak.currentStreak),
    longest: weeks(streak.longestStreak),
    week: t(weekTexts[weekStatus]),
    bonus:
      weekStatus === "COMPLETED"
        ? t("T-3447", { n: streak.bonus })
        : t("T-3448", { n: streak.nextBonus }),
    /** Por qué está en pausa la semana, si lo está. */
    pause:
      weekStatus !== "PAUSED"
        ? []
        : reasons?.length
          ? reasons.map((reason) => ({ id: reason, text: t(pauseReasonTexts[reason]) }))
          : [{ id: "pause", text: t("T-3475") }],
  };
}
