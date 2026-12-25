import { t } from "@/shared/copy";
import type { GamerProfile } from "../gamer-types";

/** Las cuatro cifras de la temporada, en el orden en que se muestran. */
export function gamerSeasonFigures(profile: GamerProfile, closed: boolean) {
  const { currentStreak, launched, rank } = profile;
  const activeDays = { label: t("T-3404"), value: String(profile.activeDays) };
  return [
    profile.rankingMetric === "POINTS"
      ? { id: "points", label: t("T-3477"), value: String(profile.points ?? "—") }
      : { id: "participations", label: t("T-3403"), value: String(profile.participations) },
    launched
      ? {
          id: "streak",
          label: t("T-3411"),
          value: t(currentStreak === 1 ? "T-3457" : "T-3413", { n: currentStreak }),
        }
      : { id: "days", ...activeDays },
    {
      id: "rank",
      label: t("T-3405"),
      value: rank === null ? t("T-3406") : t("T-3407", { n: rank }),
    },
    closed && launched
      ? { id: "played", ...activeDays }
      : {
          id: "played",
          label: t("T-3408"),
          value: t("T-3409", { n: profile.todayGames.length }),
        },
  ];
}
