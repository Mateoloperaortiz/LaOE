import { t } from "@/shared/copy";
import { presenceTexts, type VisibleStreak } from "./presence-texts";

export function PresenceStreak({ streak }: { streak: VisibleStreak }) {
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
