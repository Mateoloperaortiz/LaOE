import type { Actor } from "@/modules/identity";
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
  LEAGUE_TIERS,
  myLeague,
} from "@/modules/participation";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { dots, link, type MobileRow, type MobileScreen, rowsOr, textRow } from "./model";

type Profile = NonNullable<Awaited<ReturnType<typeof getGamerProfile>>>;
type Leaders = Awaited<ReturnType<typeof getGamerLeaderboard>>;

function gameRow(
  slug: string,
  title: string,
  detail: string,
  availability: string,
  credited: boolean,
): MobileRow {
  const [available, done, unavailable] = tList("T-2623");
  const state = credited ? done : available;
  return {
    ...link(`/app/juegos/${slug}`, title, detail),
    meta: availability === "AVAILABLE" ? state : unavailable,
  };
}

function seasonRows(profile: Profile, closed: boolean): MobileRow[] {
  if (!profile.rankingMetric) return [textRow("unavailable", t("T-3483"))];
  const activeDays = String(profile.activeDays);
  return [
    profile.rankingMetric === "POINTS"
      ? textRow("points", t("T-3477"), String(profile.points ?? "—"))
      : textRow("participations", t("T-3403"), String(profile.participations)),
    profile.launched
      ? textRow(
          "streak",
          t("T-3411"),
          t(profile.currentStreak === 1 ? "T-3457" : "T-3413", { n: profile.currentStreak }),
        )
      : textRow("days", t("T-3404"), activeDays),
    textRow(
      "rank",
      t("T-3405"),
      profile.rank === null ? t("T-3406") : t("T-3407", { n: profile.rank }),
    ),
    closed && profile.launched
      ? textRow("played", t("T-3404"), activeDays)
      : textRow("played", t("T-3408"), t("T-3409", { n: profile.todayGames.length })),
  ];
}

function rankingRows(metric: Profile["rankingMetric"] | undefined, leaders: Leaders): MobileRow[] {
  if (!metric) return [textRow("empty", t("T-3437"))];
  const byPoints = metric === "POINTS";
  return rowsOr(
    leaders.map((r) =>
      textRow(
        r.personId,
        `${r.rank}. ${r.anonymized ? t("T-223") : r.name}`,
        dots(
          byPoints && `${r.points ?? "—"} ${t("T-3477")}`,
          `${r.participations} ${t("T-3403")}`,
          `${r.activeDays} ${t("T-3404")}`,
        ),
      ),
    ),
    t(byPoints ? "T-3427" : "T-3484"),
  );
}

export async function gamesScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const id = actor.personId;
  const [color, wordle, game2048, sudoku, panal, terms, current] = await Promise.all([
    getTodayColor(id),
    getTodayWordle(id),
    getTodayGame2048(id),
    getTodaySudoku(id),
    getTodayPanal(id),
    listAllTerms(),
    getCurrentTerm(),
  ]);
  const term = terms.find((term) => term.id === url.searchParams.get("semestre")) ?? current;
  const [profile, leaders] = term
    ? await Promise.all([getGamerProfile(id, term.id), getGamerLeaderboard(term.id)])
    : [null, []];
  const wordleWon = wordle.game?.status === "WON";
  return {
    title: t("T-2621"),
    eyebrow: t("T-4894", { n: gameEditionFor(dayKeyFor(new Date())) }),
    links: [
      { id: "league", title: tList("T-4982")[0], href: "/app/juegos/liga" },
      { id: "ranking", title: t("T-3400"), href: "#ranking" },
    ],
    subtitle: t("T-3486"),
    sections: [
      {
        id: "color",
        title: t("T-3488"),
        style: "feature",
        rows: [gameRow("color", t("T-3490"), t("T-3489"), color.availability, !!color.credited)],
      },
      {
        id: "catalogue",
        title: t("T-3492"),
        rows: [
          gameRow("wordle", t("T-2626"), t("T-2627"), wordle.availability, wordleWon),
          gameRow("2048", t("T-2628"), t("T-2629"), game2048.availability, !!game2048.credited),
          gameRow("sudoku", t("T-2675"), t("T-2676"), sudoku.availability, !!sudoku.credited),
          gameRow("panal", t("T-2722"), t("T-2723"), panal.availability, !!panal.game?.points),
        ],
      },
      ...(terms.length > 1
        ? [
            {
              id: "terms",
              title: t("T-550"),
              rows: terms.map((term) => link(`/app/juegos?semestre=${term.id}`, term.code)),
            },
          ]
        : []),
      ...(profile && term
        ? [
            {
              id: "season",
              title: t("T-3401", { semestre: term.code }),
              rows: seasonRows(profile, !!term.pointsClosedAt),
            },
          ]
        : []),
      { id: "ranking", title: t("T-3400"), rows: rankingRows(profile?.rankingMetric, leaders) },
    ],
  };
}
export async function leagueScreen(actor: Actor): Promise<MobileScreen> {
  const league = await myLeague(actor.personId);
  const [title, intro, table, up] = tList("T-4982");
  if (!league)
    return {
      title,
      subtitle: intro,
      sections: [{ id: "join", rows: [link("/app/ajustes/notificaciones", tList("T-4965")[0])] }],
    };
  const tier = tLabels("T-4983", LEAGUE_TIERS)[league.tier];
  return {
    title: `${title} · ${tier}`,
    subtitle: `${t("T-4985", { n: league.myPoints })} · ${up}`,
    sections: [
      ...(league.promoted
        ? [{ id: "promoted", rows: [textRow("celebration", t("T-4984", { liga: tier }))] }]
        : []),
      {
        id: "table",
        title: table,
        rows: league.table.map((r, index) =>
          textRow(r.personId, `${index + 1}. ${r.name}`, t("T-4985", { n: r.points })),
        ),
      },
    ],
  };
}
