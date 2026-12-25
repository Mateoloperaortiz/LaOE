import { getDb } from "@/db/client";
import { getEnv } from "@/env";
import { listActiveMemberRefs } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { findTermContaining } from "@/modules/terms";
import { t } from "@/shared/copy";
import { splitTitleBody } from "@/shared/copy/render";
import { startOfNextDayIn } from "@/shared/lib/dates-pure";
import type { GamerParticipation } from "../gamer-types";
import { loadGamerParticipations } from "./gamer";
import { gamerStreak } from "./gamer-pure";
import { getGamificationLaunch } from "./gamification-launch";
import { dayKeyFor } from "./gamification-pure";
import { enqueueInBatches } from "./notification-batches";

interface GamerStreakReminderResult {
  day: string;
  audience: number;
  enqueued: number;
}

/** Quienes llevan una racha y no han jugado hoy, según les quede o no el comodín de la semana. */
function atRiskOfLosing(
  members: Awaited<ReturnType<typeof listActiveMemberRefs>>,
  participations: GamerParticipation[],
  term: { startsOn: string; endsOn: string },
  today: string,
): { withWildcard: string[]; wildcardUsed: string[] } {
  const daysByPerson = new Map<string, string[]>();
  for (const { personId, day } of participations) {
    daysByPerson.set(personId, [...(daysByPerson.get(personId) ?? []), day]);
  }
  const withWildcard: string[] = [];
  const wildcardUsed: string[] = [];
  for (const { personId, anonymized } of members) {
    const days = daysByPerson.get(personId);
    if (anonymized || !days || days.includes(today)) continue;
    const streak = gamerStreak(days, term.startsOn, term.endsOn, today);
    if (streak.currentStreak === 0) continue;
    (streak.weekWildcardUsed ? wildcardUsed : withWildcard).push(personId);
  }
  return { withWildcard, wildcardUsed };
}

/**
 * Aviso opcional de las 20:00 (ADR-131). Lee los hechos del semestre una sola vez. El bus respeta el
 * opt-in al entregar y descarta el aviso a medianoche.
 */
export async function runGamerStreakReminder(now = new Date()): Promise<GamerStreakReminderResult> {
  const day = dayKeyFor(now);
  const empty = { day, audience: 0, enqueued: 0 };
  if (!(await requireConfig("gamification.enabled"))) return empty;
  const { launchedAt } = await getGamificationLaunch();
  const launched = launchedAt !== null && Date.parse(launchedAt) <= now.getTime();
  if (!launched) return empty;
  const db = getDb();
  const term = await findTermContaining(day, db);
  if (!term || term.pointsClosedAt) return empty;

  const [members, participations] = await Promise.all([
    listActiveMemberRefs(true),
    loadGamerParticipations(term.id, db),
  ]);
  const { withWildcard, wildcardUsed } = atRiskOfLosing(members, participations, term, day);
  const notification = {
    kind: "GAMER_STREAK",
    url: "/app/juegos",
    tag: "gamer-streak",
    dedupeKey: `gamer-streak:${day}`,
    expiresAt: startOfNextDayIn(getEnv().APP_TIMEZONE, now).toISOString(),
  } as const;
  const enqueued =
    (await enqueueInBatches(
      withWildcard,
      { ...notification, ...splitTitleBody(t("T-3453")) },
      `gamer-streak-reminder:${day}:available`,
    )) +
    (await enqueueInBatches(
      wildcardUsed,
      { ...notification, ...splitTitleBody(t("T-3454")) },
      `gamer-streak-reminder:${day}:used`,
    ));
  return { day, audience: withWildcard.length + wildcardUsed.length, enqueued };
}
