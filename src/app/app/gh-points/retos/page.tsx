import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { listChallengesForMember } from "@/modules/participation";
import { ChallengeCard } from "@/modules/participation/components/ChallengeCard";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { NoTerm } from "../../_ui/NoTerm";
import { Vacio } from "../../_ui/Vacio";
import { PillLink } from "../_ui/PillLink";
import { requireGamification } from "../_ui/require-gamification";
import { CHALLENGE_FILTER_KEYS, filterChallenges } from "./challenge-filters";

// Retos del miembro (ADR-067): los del semestre actual filtrados por su público y por su entrega.

export const metadata: Metadata = { title: t("T-2406") };

export default async function RetosPage({ searchParams }: PageProps<"/app/gh-points/retos">) {
  const actor = await requireActor("/app/gh-points/retos");
  await requireGamification();
  const search = await searchParams;
  const term = await getCurrentTerm();
  if (!term) {
    return <NoTerm title={t("T-2406")} />;
  }
  const { filter, cards } = filterChallenges(
    await listChallengesForMember(actor.personId, term.id),
    single(search.filtro),
  );
  const labels = tLabels("T-2448", CHALLENGE_FILTER_KEYS);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-display-lg">{t("T-2406")}</h1>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-2407")}</p>
      </header>

      <nav aria-label={t("T-2406")} className="flex flex-wrap gap-2">
        {CHALLENGE_FILTER_KEYS.map((value) => (
          <PillLink
            key={value}
            href={`/app/gh-points/retos?filtro=${value}`}
            current={value === filter}
          >
            {labels[value] ?? value}
          </PillLink>
        ))}
      </nav>

      {cards.length === 0 ? (
        <Vacio texto={t("T-2408")} elemento="estrella" color="text-oe-yellow" />
      ) : (
        <ul className="grid list-none gap-4 p-0 sm:grid-cols-2">
          {cards.map((card) => (
            <li key={card.id}>
              <Link
                href={`/app/gh-points/retos/${card.id}`}
                aria-label={card.title}
                className="block no-underline"
              >
                <ChallengeCard card={card} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
