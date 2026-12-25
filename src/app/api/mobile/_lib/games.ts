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
import { link, type MobileScreen, textRow } from "./model";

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
  const [available, credited, unavailable] = tList("T-2623");
  function game(
    slug: string,
    title: string,
    detail: string,
    availability: string,
    hasCredit: boolean,
  ) {
    return {
      ...link(`/app/juegos/${slug}`, title, detail),
      meta: availability !== "AVAILABLE" ? unavailable : hasCredit ? credited : available,
    };
  }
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
        rows: [game("color", t("T-3490"), t("T-3489"), color.availability, !!color.credited)],
      },
      {
        id: "catalogue",
        title: t("T-3492"),
        rows: [
          game(
            "wordle",
            t("T-2626"),
            t("T-2627"),
            wordle.availability,
            wordle.game?.status === "WON",
          ),
          game("2048", t("T-2628"), t("T-2629"), game2048.availability, !!game2048.credited),
          game("sudoku", t("T-2675"), t("T-2676"), sudoku.availability, !!sudoku.credited),
          game("panal", t("T-2722"), t("T-2723"), panal.availability, !!panal.game?.points),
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
              rows: profile.rankingMetric
                ? [
                    profile.rankingMetric === "POINTS"
                      ? textRow("points", t("T-3477"), String(profile.points ?? "—"))
                      : textRow("participations", t("T-3403"), String(profile.participations)),
                    profile.launched
                      ? textRow(
                          "streak",
                          t("T-3411"),
                          t(profile.currentStreak === 1 ? "T-3457" : "T-3413", {
                            n: profile.currentStreak,
                          }),
                        )
                      : textRow("days", t("T-3404"), String(profile.activeDays)),
                    textRow(
                      "rank",
                      t("T-3405"),
                      profile.rank === null ? t("T-3406") : t("T-3407", { n: profile.rank }),
                    ),
                    term.pointsClosedAt && profile.launched
                      ? textRow("played", t("T-3404"), String(profile.activeDays))
                      : textRow(
                          "played",
                          t("T-3408"),
                          t("T-3409", { n: profile.todayGames.length }),
                        ),
                  ]
                : [textRow("unavailable", t("T-3483"))],
            },
          ]
        : []),
      {
        id: "ranking",
        title: t("T-3400"),
        rows: profile?.rankingMetric
          ? leaders.length
            ? leaders.map((r) =>
                textRow(
                  r.personId,
                  `${r.rank}. ${r.anonymized ? t("T-223") : r.name}`,
                  [
                    profile.rankingMetric === "POINTS" ? `${r.points ?? "—"} ${t("T-3477")}` : null,
                    `${r.participations} ${t("T-3403")}`,
                    `${r.activeDays} ${t("T-3404")}`,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                ),
              )
            : [textRow("empty", t(profile.rankingMetric === "POINTS" ? "T-3427" : "T-3484"))]
          : [textRow("empty", t("T-3437"))],
      },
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
