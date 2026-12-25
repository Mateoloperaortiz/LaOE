import type { MemberHome } from "@/app/_reads/member-home";
import { gameEditionFor } from "@/modules/participation";
import { ChallengeCard } from "@/modules/participation/components/ChallengeCard";
import { t, tList } from "@/shared/copy";
import { dayKeyFor } from "@/shared/lib/dates-pure";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { buttonClass } from "@/shared/ui/Button";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { DeviceGamepad2Icon } from "@/shared/ui/icons/DeviceGamepad2Icon";
import { Block } from "./Block";

/** Juegos y retos. Sin reto que mostrar, el bloque no queda vacío: lleva a los juegos del día. */
export function Play({
  challenge,
  waiting,
}: {
  challenge: MemberHome["nextChallenge"];
  /** Hay término con retos, pero ninguno abierto para la persona. */
  waiting: boolean;
}) {
  const title = tList("T-4890")[2];
  if (!challenge) {
    return (
      <Block id="juegos-y-retos" title={title}>
        <Link href="/app/juegos" className="member-play-link">
          <DeviceGamepad2Icon size={36} className="shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">{t("T-4893")}</span>
            <span className="text-secundario text-tinta-secundaria">
              {t("T-4894", { n: gameEditionFor(dayKeyFor(new Date())) })}
            </span>
            {waiting ? (
              <span className="text-secundario text-tinta-secundaria">{t("T-2447")}</span>
            ) : null}
          </span>
          <ChevronRightIcon size={16} className="shrink-0 text-tinta-secundaria" />
        </Link>
      </Block>
    );
  }
  return (
    <Block id="juegos-y-retos" title={title} link={{ href: "/app/juegos", label: t("T-4893") }}>
      <div className="flex flex-col items-start gap-3">
        <p className="etiqueta-corta text-tinta-secundaria">{t("T-2445")}</p>
        <ChallengeCard card={challenge} />
        <Link
          href={`/app/gh-points/retos/${challenge.id}`}
          className={buttonClass({ variant: "secondary" })}
        >
          {t("T-2446")}
        </Link>
      </div>
    </Block>
  );
}
