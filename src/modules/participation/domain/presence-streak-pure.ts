import { APP_TIME_ZONE, addDays, atHourIn } from "@/shared/lib/dates-pure";
import type { PresencePauseReason, PresenceStreak, PresenceWeek } from "../presence-types";
import { type AttendanceExtent, isCompleteAttendance } from "./check-in-pure";
import { dayKeyFor, weekKeyFor } from "./gamification-pure";

type MembershipStatus = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";

export interface PresenceMemberHistory {
  firstTermId: string;
  joinedAt: Date;
  status: MembershipStatus;
  changes: readonly { at: Date; from: MembershipStatus | null; to: MembershipStatus }[];
  committees: readonly { committeeId: string; joinedAt: Date | null; leftAt: Date | null }[];
}

export interface PresenceOccasionFact {
  startsAt: Date;
  openedAt: Date | null;
  status: "DRAFT" | "OPEN" | "CLOSED" | "CANCELLED";
  committeeId: string | null;
  newMembersOnly: boolean;
  checkInStatus: "APPROVED" | "PENDING" | "REJECTED" | "CANCELLED" | "EXCUSED" | null;
  attendanceExtent?: AttendanceExtent | null;
}

/** El bono es fijo por semana; nunca multiplica asistencias ni premios de retos. */
export function presenceBonusFor(streakWeeks: number): number {
  return streakWeeks < 2 ? 0 : streakWeeks < 4 ? streakWeeks : 5;
}

function statusAt(member: PresenceMemberHistory, at: Date): MembershipStatus {
  let status = member.changes[0]?.from ?? member.changes[0]?.to ?? member.status;
  for (const change of member.changes) {
    if (change.at > at) break;
    status = change.to;
  }
  return status;
}

function onLeaveDuring(member: PresenceMemberHistory, from: Date, to: Date): boolean {
  if (statusAt(member, from) === "ON_LEAVE") return true;
  return member.changes.some(
    (change) => change.to === "ON_LEAVE" && change.at >= from && change.at < to,
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

interface PresenceTerm {
  id: string;
  startsOn: string;
  endsOn: string;
}

/** Con qué se juzgan las actividades de una semana. */
interface WeekScope {
  term: PresenceTerm;
  member: PresenceMemberHistory | null;
  joinedAt: Date;
  /** Comienzo de la semana, del semestre o el ingreso: lo que ocurra más tarde. */
  cutoff: Date;
  notice24hEffectiveAt: Date | null;
  now: Date;
}

const uses24hNotice = ({ notice24hEffectiveAt }: WeekScope, row: PresenceOccasionFact) =>
  notice24hEffectiveAt !== null && row.startsAt >= notice24hEffectiveAt;

const publicationDeadline = (week: WeekScope, row: PresenceOccasionFact) =>
  uses24hNotice(week, row) ? new Date(row.startsAt.getTime() - DAY_MS) : week.cutoff;

function wasAttended({ member, now }: WeekScope, row: PresenceOccasionFact): boolean {
  return (
    row.checkInStatus !== null &&
    isCompleteAttendance({
      status: row.checkInStatus,
      attendanceExtent: row.attendanceExtent === undefined ? "FULL" : row.attendanceExtent,
    }) &&
    row.startsAt <= now &&
    (!member || statusAt(member, row.startsAt) !== "ON_LEAVE")
  );
}

function wasInvited({ term, member, joinedAt }: WeekScope, row: PresenceOccasionFact): boolean {
  if (!member || row.startsAt < joinedAt) return false;
  const status = statusAt(member, row.startsAt);
  if (status !== "ACTIVE" && status !== "HONORARY") return false;
  if (row.newMembersOnly && member.firstTermId !== term.id) return false;
  return (
    !row.committeeId ||
    member.committees.some(
      (item) =>
        item.committeeId === row.committeeId &&
        (!item.joinedAt || item.joinedAt <= row.startsAt) &&
        (!item.leftAt || item.leftAt > row.startsAt),
    )
  );
}

/**
 * Tener oferta no equivale a poder perder la semana: una publicación tardía permite cumplir, pero
 * conserva la protección. Solo una actividad publicada a tiempo se puede omitir.
 */
function couldBeMissed(week: WeekScope, row: PresenceOccasionFact): boolean {
  return (
    row.checkInStatus !== "EXCUSED" &&
    row.openedAt !== null &&
    row.openedAt <= publicationDeadline(week, row) &&
    (!uses24hNotice(week, row) || row.openedAt <= week.now)
  );
}

function pauseReasonsFor(
  week: WeekScope,
  onLeave: boolean,
  facts: readonly PresenceOccasionFact[],
  invited: readonly PresenceOccasionFact[],
): PresencePauseReason[] {
  const unexcused = invited.filter((row) => row.checkInStatus !== "EXCUSED");
  const isPublished = (
    row: PresenceOccasionFact,
  ): row is PresenceOccasionFact & { openedAt: Date } =>
    row.openedAt !== null && row.openedAt <= week.now;
  const late = unexcused
    .filter(isPublished)
    .filter((row) => row.openedAt > publicationDeadline(week, row));
  const reasons: PresencePauseReason[] = [];
  if (onLeave) reasons.push("ON_LEAVE");
  if (unexcused.length < invited.length) reasons.push("EXCUSED");
  if (late.some((row) => !uses24hNotice(week, row))) reasons.push("LATE_PUBLICATION");
  if (late.some((row) => uses24hNotice(week, row))) reasons.push("SHORT_NOTICE");
  if (!unexcused.every(isPublished)) reasons.push("INSUFFICIENT_HISTORY");
  if (reasons.length > 0) return reasons;
  // Sin hechos de la semana podemos afirmar que no hay actividades registradas. Si existen hechos
  // pero no se demuestra su elegibilidad/publicación, no se inventa ausencia de oferta.
  return [facts.length === 0 ? "NO_RECORDED_ACTIVITIES" : "INSUFFICIENT_HISTORY"];
}

/**
 * Reconstrucción determinista: las semanas sin oportunidades pausan, el día de aprobación no
 * participa y la semana corriente no se pierde antes de terminar. Desde la vigencia de ADR-132,
 * omitir exige publicación demostrada al menos 24 h antes del inicio; las actividades anteriores
 * conservan el corte de comienzo de semana (o ingreso). Una aprobación siempre puede cumplirla.
 */
export function presenceStreakFromFacts(input: {
  term: PresenceTerm;
  member: PresenceMemberHistory | null;
  occasions: readonly PresenceOccasionFact[];
  launchedAt: Date | null;
  notice24hEffectiveAt?: Date | null;
  now: Date;
}): PresenceStreak {
  const { term, member, occasions, launchedAt, now } = input;
  const today = dayKeyFor(now);
  const weekKey = weekKeyFor(now);
  const weeks: PresenceWeek[] = [];
  let currentStreak = 0;
  let longestStreak = 0;
  const start = atHourIn(APP_TIME_ZONE, term.startsOn, 0);
  // Pertenencias históricas sin fecha representan el ingreso del roster, no su fecha de importación.
  const joinedAt =
    member?.firstTermId === term.id && !member.committees.some((row) => row.joinedAt === null)
      ? member.joinedAt
      : start;
  const endDay = today < term.endsOn ? today : term.endsOn;
  for (let key = weekKeyFor(start); key <= endDay; key = addDays(key, 7)) {
    const from = atHourIn(APP_TIME_ZONE, key, 0);
    const to = atHourIn(APP_TIME_ZONE, addDays(key, 7), 0);
    const week: WeekScope = {
      term,
      member,
      joinedAt,
      cutoff: new Date(Math.max(from.getTime(), start.getTime(), joinedAt.getTime())),
      notice24hEffectiveAt: input.notice24hEffectiveAt ?? null,
      now,
    };
    const facts = occasions.filter(
      (row) =>
        row.startsAt >= from &&
        row.startsAt < to &&
        row.startsAt >= start &&
        dayKeyFor(row.startsAt) <= term.endsOn &&
        row.status !== "DRAFT" &&
        row.status !== "CANCELLED",
    );
    const attended = facts.filter((row) => wasAttended(week, row));
    const invited = facts.filter((row) => wasInvited(week, row));
    const onLeave = member !== null && onLeaveDuring(member, from, to);
    let status: PresenceWeek["status"];
    let bonus = 0;
    if (attended.length > 0) {
      currentStreak += 1;
      longestStreak = Math.max(longestStreak, currentStreak);
      status = "COMPLETED";
      if (launchedAt && attended.some((row) => row.startsAt >= launchedAt))
        bonus = presenceBonusFor(currentStreak);
    } else if (onLeave || !invited.some((row) => couldBeMissed(week, row))) {
      status = "PAUSED";
    } else if (to > now && today <= term.endsOn) {
      status = "PENDING";
    } else {
      status = "MISSED";
      currentStreak = 0;
    }
    const pauseReasons = status === "PAUSED" ? pauseReasonsFor(week, onLeave, facts, invited) : [];
    weeks.push({ weekKey: key, status, streak: currentStreak, bonus, pauseReasons });
  }
  const current = weeks.find((row) => row.weekKey === weekKey) ?? weeks.at(-1);
  return {
    recognitionAvailable: true,
    launched: launchedAt !== null && launchedAt <= now,
    currentStreak,
    longestStreak,
    weekKey,
    weekStatus: current?.status ?? "PAUSED",
    bonus: current?.bonus ?? 0,
    nextBonus: presenceBonusFor(currentStreak + 1),
    weeks,
    weekPauseReasons: current?.pauseReasons ?? [],
  };
}
