import type { MemberChallengeCard } from "@/modules/participation";
import { ChallengeCard } from "@/modules/participation/components/ChallengeCard";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function NextChallenge({ card }: { card: MemberChallengeCard | null }) {
  return (
    <section aria-labelledby="proximo-reto" className="flex flex-col items-start gap-4">
      <h2 id="proximo-reto" className="text-display-md">
        {t("T-2445")}
      </h2>
      {card ? (
        <>
          <ChallengeCard card={card} />
          <Link href={`/app/gh-points/retos/${card.id}`} className="boton-primario">
            {t("T-2446")}
          </Link>
        </>
      ) : (
        <p className="text-sm text-tinta-suave">{t("T-2447")}</p>
      )}
    </section>
  );
}
