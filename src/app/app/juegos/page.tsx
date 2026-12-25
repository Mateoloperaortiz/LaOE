import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import {
  dayKeyFor,
  gameEditionFor,
  getGamerLeaderboard,
  getGamerProfile,
  getTodayColor,
  getTodayGame2048,
  getTodayPanal,
  getTodaySudoku,
  getTodayWordle,
} from "@/modules/participation";
import { GamePreview } from "@/modules/participation/components/GamePreview";
import {
  GamerLeaderboard,
  GamerSeason,
  GamerStreak,
} from "@/modules/participation/components/GamerSeason";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { TermForm } from "../_ui/TermForm";
import styles from "./Juegos.module.css";

// Biblioteca de juegos (ADR-134). Cada juego vive en su ruta: las lecturas de aquí no inician
// partidas.

export const metadata: Metadata = { title: t("T-2621") };

type Estado = 0 | 1 | 2; // T-2623: disponible hoy · ya sumaste hoy · no disponible ahora

function estadoDe(hoy: { availability: string }, sumado: unknown): Estado {
  if (hoy.availability !== "AVAILABLE") return 2;
  return sumado ? 1 : 0;
}

function EstadoDeHoy({ estado }: { estado: Estado }) {
  const fondos = ["sky", "amarillo", "paper"] as const;
  return <Insignia fondo={fondos[estado]}>{tList("T-2623")[estado]}</Insignia>;
}

const CATALOGUE = [
  { game: "WORDLE", href: "/app/juegos/wordle", name: "T-2626", summary: "T-2627" },
  { game: "GAME2048", href: "/app/juegos/2048", name: "T-2628", summary: "T-2629" },
  { game: "SUDOKU", href: "/app/juegos/sudoku", name: "T-2675", summary: "T-2676" },
  { game: "PANAL", href: "/app/juegos/panal", name: "T-2722", summary: "T-2723" },
] as const;

function Catalogue({ states }: { states: Record<(typeof CATALOGUE)[number]["game"], Estado> }) {
  return (
    <section aria-labelledby="games-catalogue-title">
      <h2 id="games-catalogue-title" className={styles.catalogueTitle}>
        {t("T-3492")}
      </h2>
      <ul className={styles.catalogue}>
        {CATALOGUE.map(({ game, href, name, summary }) => (
          <li key={href}>
            <Link href={href} className={styles.gameLink}>
              <GamePreview game={game} />
              <div className={styles.gameCopy}>
                <h3 className={styles.gameName}>{t(name)}</h3>
                <p className={styles.gameDescription}>{t(summary)}</p>
                <EstadoDeHoy estado={states[game]} />
              </div>
              <ArrowRightIcon />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** El juego de color, destacado sobre el catálogo. */
function ColorFeature({ state }: { state: Estado }) {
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
          <EstadoDeHoy estado={state} />
        </div>
      </div>
      <div className={styles.featureArt}>
        <GamePreview game="COLOR" featured />
      </div>
    </section>
  );
}

export default async function JuegosPage({ searchParams }: PageProps<"/app/juegos">) {
  const actor = await requireActor("/app/juegos");
  const search = await searchParams;
  const [wordle, game2048, sudoku, panal, color, terms, current] = await Promise.all([
    getTodayWordle(actor.personId),
    getTodayGame2048(actor.personId),
    getTodaySudoku(actor.personId),
    getTodayPanal(actor.personId),
    getTodayColor(actor.personId),
    listAllTerms(),
    getCurrentTerm(),
  ]);
  const term = terms.find((item) => item.id === single(search.semestre)) ?? current;
  const [profile, leaderboard] = term
    ? await Promise.all([getGamerProfile(actor.personId, term.id), getGamerLeaderboard(term.id)])
    : [null, []];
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

      <ColorFeature state={estadoDe(color, color.credited)} />

      <Catalogue
        states={{
          WORDLE: estadoDe(wordle, wordle.game?.status === "WON"),
          GAME2048: estadoDe(game2048, game2048.credited),
          SUDOKU: estadoDe(sudoku, sudoku.credited),
          PANAL: estadoDe(panal, panal.game?.points),
        }}
      />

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
