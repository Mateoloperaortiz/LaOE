import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { GAME_CATALOGUE, gameStatus, loadGames } from "@/app/_reads/games";
import { requireActor } from "@/modules/identity";
import { type GamerGame, gameEditionFor, type TodayGame } from "@/modules/participation";
import { GamePreview } from "@/modules/participation/components/GamePreview";
import {
  GamerLeaderboard,
  GamerSeason,
  GamerStreak,
} from "@/modules/participation/components/GamerSeason";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { dayKeyFor } from "@/shared/lib/dates-pure";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { TermForm } from "../_ui/TermForm";
import styles from "./games.module.css";

// Biblioteca de juegos (ADR-134). Cada juego vive en su ruta: las lecturas de aquí no inician
// partidas.

export const metadata: Metadata = { title: t("T-2621") };

function TodayStatus({ game }: { game: TodayGame }) {
  const status = gameStatus(game);
  const backgrounds = ["sky", "amarillo", "paper"] as const;
  return <Insignia background={backgrounds[status]}>{tList("T-2623")[status]}</Insignia>;
}

function Catalogue({ games }: { games: Record<GamerGame, TodayGame> }) {
  return (
    <section aria-labelledby="games-catalogue-title">
      <h2 id="games-catalogue-title" className={styles.catalogueTitle}>
        {t("T-3492")}
      </h2>
      <ul className={styles.catalogue}>
        {GAME_CATALOGUE.map(({ game, href, name, summary }) => (
          <li key={href}>
            <Link href={href} className={styles.gameLink}>
              <GamePreview game={game} />
              <div className={styles.gameCopy}>
                <h3 className={styles.gameName}>{t(name)}</h3>
                <p className={styles.gameDescription}>{t(summary)}</p>
                <TodayStatus game={games[game]} />
              </div>
              <ArrowRightIcon />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ColorFeature({ game }: { game: TodayGame }) {
  return (
    <section className={styles.feature} aria-labelledby="color-feature-title" data-capa="marca">
      <div>
        <h2 id="color-feature-title" className={styles.featureQuestion}>
          {t("T-3488")}
        </h2>
        <p className={styles.featureText}>{t("T-3489")}</p>
        <Link href="/app/juegos/color" className={styles.featureAction}>
          {t("T-3490")}
          <ArrowRightIcon />
        </Link>
        <p className={styles.featureNote}>{t("T-3491")}</p>
        <div className="mt-3">
          <TodayStatus game={game} />
        </div>
      </div>
      <div className={styles.featureArt}>
        <GamePreview game="COLOR" />
      </div>
    </section>
  );
}

export default async function GamesPage({ searchParams }: PageProps<"/app/juegos">) {
  const actor = await requireActor("/app/juegos");
  const search = await searchParams;
  const { games, terms, current, term, profile, leaderboard } = await loadGames(
    actor.personId,
    single(search.semestre),
  );
  const closed = Boolean(term?.pointsClosedAt) || term?.id !== current?.id;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-display-lg">{t("T-2621")}</h1>
            <span className="text-sm text-tinta-secundaria">
              {t("T-4894", { n: gameEditionFor(dayKeyFor(new Date())) })}
            </span>
          </div>
          <p className={styles.intro}>{t("T-3486")}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/app/juegos/liga" className={styles.rankingLink}>
            {tList("T-4982")[0]}
            <ArrowRightIcon />
          </Link>
          <Link href="#mas-gamer" className={styles.rankingLink}>
            {t("T-3400")}
            <ArrowRightIcon />
          </Link>
        </div>
      </header>

      <ColorFeature game={games.COLOR} />

      <Catalogue games={games} />

      <div id="mas-gamer" className={styles.gamer}>
        {terms.length > 1 ? (
          <TermForm
            terms={terms}
            selected={term?.id}
            action="/app/juegos#mas-gamer"
            id="gamer-semestre"
            look={{
              form: styles.semester,
              select: "rounded-xl border-2 border-borde bg-fondo px-3 py-2",
              button: "boton-secundario px-3 py-2 text-sm",
            }}
          />
        ) : null}
        {term && profile ? (
          <>
            <GamerSeason profile={profile} termCode={term.code} closed={closed} />
            <GamerStreak profile={profile} closed={closed} />
            <GamerLeaderboard
              leaderboard={leaderboard}
              personId={actor.personId}
              rankingMetric={profile.rankingMetric}
            />
          </>
        ) : (
          <p className="text-sm text-tinta-suave">{t("T-3437")}</p>
        )}
      </div>
    </div>
  );
}
