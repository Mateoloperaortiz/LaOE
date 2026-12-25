import { GAME_CATALOGUE, gameStatus, loadGames } from "@/app/_reads/games";
import type { Actor } from "@/modules/identity";
import {
  dayKeyFor,
  type GamerProfile,
  type GamerStanding,
  gameEditionFor,
  LEAGUE_TIERS,
  myLeague,
  type TodayGame,
} from "@/modules/participation";
import { t, tLabels, tList } from "@/shared/copy";
import {
  dots,
  link,
  type MobileRow,
  type MobileScreen,
  rowsOr,
  termsSection,
  textRow,
} from "./model";

function gameRow(href: string, title: string, detail: string, game: TodayGame): MobileRow {
  return { ...link(href, title, detail), meta: tList("T-2623")[gameStatus(game)] };
}

function seasonRows(profile: GamerProfile, closed: boolean): MobileRow[] {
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

function rankingRows(
  metric: GamerProfile["rankingMetric"] | undefined,
  leaders: GamerStanding[],
): MobileRow[] {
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
  const { games, terms, term, profile, leaderboard } = await loadGames(
    actor.personId,
    url.searchParams.get("semestre"),
  );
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
        rows: [gameRow("/app/juegos/color", t("T-3490"), t("T-3489"), games.COLOR)],
      },
      {
        id: "catalogue",
        title: t("T-3492"),
        rows: GAME_CATALOGUE.map(({ game, href, name, summary }) =>
          gameRow(href, t(name), t(summary), games[game]),
        ),
      },
      ...termsSection("terms", terms, ({ id }) => `/app/juegos?semestre=${id}`),
      ...(profile && term
        ? [
            {
              id: "season",
              title: t("T-3401", { semestre: term.code }),
              rows: seasonRows(profile, !!term.pointsClosedAt),
            },
          ]
        : []),
      { id: "ranking", title: t("T-3400"), rows: rankingRows(profile?.rankingMetric, leaderboard) },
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
