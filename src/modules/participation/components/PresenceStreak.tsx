import { type CopyCode, t } from "@/shared/copy";
import type { PresencePauseReason } from "../presence-types";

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

interface Streak {
  recognitionAvailable: boolean;
  launched: boolean;
  currentStreak: number;
  longestStreak: number;
  weekStatus: "COMPLETED" | "PENDING" | "PAUSED" | "MISSED";
  weekPauseReasons?: PresencePauseReason[];
  bonus: number;
  nextBonus: number;
}

/** Lo que se dice de la racha; `unavailable`, mientras no haya racha que mostrar. */
export function presenceTexts(streak: Streak) {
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

export function PresenceStreak({ streak }: { streak: Streak }) {
  const texts = presenceTexts(streak);
  if (texts.unavailable) {
    return (
      <section aria-labelledby="presence-streak" className="flex flex-col gap-3">
        <h2 id="presence-streak" className="text-display-md">
          {t("T-3440")}
        </h2>
        <p className="max-w-prose text-sm text-tinta-suave">{texts.unavailable}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="presence-streak" className="flex flex-col gap-4">
      <h2 id="presence-streak" className="text-display-md">
        {t("T-3440")}
      </h2>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-3441")}</p>
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <dt className="text-sm text-tinta-suave">{t("T-3411")}</dt>
          <dd className="font-semibold tabular-nums">{texts.current}</dd>
        </div>
        <div>
          <dt className="text-sm text-tinta-suave">{t("T-3412")}</dt>
          <dd className="font-semibold tabular-nums">{texts.longest}</dd>
        </div>
      </dl>
      <p className="font-semibold">{texts.week}</p>
      {texts.pause.length > 0 ? (
        <div className="flex max-w-prose flex-col gap-2 text-sm text-tinta-suave">
          {texts.pause.map(({ id, text }) => (
            <p key={id}>{text}</p>
          ))}
        </div>
      ) : null}
      <p className="text-sm">{texts.bonus}</p>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">{t("T-3449")}</summary>
        <p className="mt-3 max-w-prose text-tinta-suave">{t("T-3450")}</p>
      </details>
    </section>
  );
}
