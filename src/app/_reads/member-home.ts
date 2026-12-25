import { agendaItems } from "@/app/_lib/agenda-items";
import { loadTodo } from "@/app/_reads/todo";
import { countSubscriptionsFor, countUnreadInbox } from "@/modules/comms";
import { listMemberAnnouncements } from "@/modules/content";
import { getOnboarding } from "@/modules/crm";
import { findUpcomingEditionsForMembers } from "@/modules/events";
import type { Actor } from "@/modules/identity";
import {
  balanceFor,
  listActiveGoals,
  listMemberAgenda,
  loadGamificationSettings,
  nextChallengeForMember,
} from "@/modules/participation";
import { canParticipate, getCurrentCommittees } from "@/modules/people";
import { getPersonPermanence, listTeamParticipations } from "@/modules/permanence";
import { dayKeyFor } from "@/shared/lib/dates-pure";

export type MemberHome = Awaited<ReturnType<typeof loadMemberHome>>;

export async function loadMemberHome(actor: Actor) {
  const participationAllowed = canParticipate(actor.membershipStatus);
  const [mine, editions, announcements, devices, gamification, unread] = await Promise.all([
    getCurrentCommittees(actor.personId),
    findUpcomingEditionsForMembers(6),
    listMemberAnnouncements(6),
    countSubscriptionsFor(actor.personId),
    loadGamificationSettings(),
    countUnreadInbox(actor.personId),
  ]);
  const onboardingTermId = participationAllowed && mine.term && mine.isNew ? mine.term.id : null;
  const nextChallengeTerm = gamification.enabled && participationAllowed ? mine.term : null;
  const [steps, balance, occasions, permanence, todo, [goal], teams, nextChallenge] =
    await Promise.all([
      onboardingTermId ? getOnboarding(actor.personId, onboardingTermId) : [],
      mine.term ? balanceFor(actor.personId, mine.term.id) : 0,
      mine.term ? listMemberAgenda(mine.term.id) : [],
      mine.term ? getPersonPermanence(actor.personId, mine.term) : null,
      loadTodo(actor.personId, mine.term?.id ?? null, participationAllowed),
      // La meta colectiva más cercana a cumplirse (ADR-177): una suma sin nombres.
      listActiveGoals(
        mine.committees.map((item) => item.committeeId),
        dayKeyFor(new Date()),
      ),
      mine.term ? listTeamParticipations([actor.personId], mine.term.id) : null,
      nextChallengeTerm ? nextChallengeForMember(actor.personId, nextChallengeTerm.id) : null,
    ]);
  const committeeNames = new Map(
    mine.committees.map((item) => [item.committeeId, item.committeeName]),
  );
  const pendingSteps = steps.filter((step) => !step.doneAt);
  const doneSteps = steps.filter((step) => step.doneAt);
  const allDone = steps.length > 0 && pendingSteps.length === 0;
  const [nextItem] = agendaItems(occasions, editions);
  const showPermanence =
    participationAllowed &&
    permanence !== null &&
    (permanence.result.evaluated || permanence.notices.length > 0);

  return {
    mine,
    announcements,
    devices,
    unread,
    participationAllowed,
    onboardingTermId,
    balance,
    permanence,
    todo,
    goal,
    committeeNames,
    teams,
    pendingSteps,
    doneSteps,
    allDone,
    nextItem,
    nextChallengeTerm,
    nextChallenge,
    showPermanence,
  };
}
