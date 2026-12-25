import { countSubscriptionsFor, countUnreadInbox } from "@/modules/comms";
import { listMemberAnnouncements } from "@/modules/content";
import { getOnboarding } from "@/modules/crm";
import { findUpcomingEditionsForMembers } from "@/modules/events";
import type { Actor } from "@/modules/identity";
import {
  balanceFor,
  dayKeyFor,
  listActiveGoals,
  listMemberAgenda,
  loadGamificationSettings,
  nextChallengeForMember,
} from "@/modules/participation";
import { canParticipate, getMyMembership } from "@/modules/people";
import { getPersonPermanence, listTeamParticipations } from "@/modules/permanence";
import { agendaItems } from "./MemberAgenda";
import { loadTodo } from "./today";

export async function loadMemberHome(actor: Actor) {
  const participationAllowed = canParticipate(actor.membershipStatus);
  const [mine, editions, announcements, devices, gamification, unread] = await Promise.all([
    getMyMembership(actor.personId),
    findUpcomingEditionsForMembers(6),
    listMemberAnnouncements(6),
    countSubscriptionsFor(actor.personId),
    loadGamificationSettings(),
    countUnreadInbox(actor.personId),
  ]);
  const onboardingTermId = participationAllowed && mine.term && mine.isNew ? mine.term.id : null;
  const nextChallengeTerm = gamification.enabled && participationAllowed ? mine.term : null;
  const [steps, saldo, ocasiones, permanence, todo, goals, teams, nextChallenge] =
    await Promise.all([
      onboardingTermId ? getOnboarding(actor.personId, onboardingTermId) : Promise.resolve([]),
      mine.term ? balanceFor(actor.personId, mine.term.id) : Promise.resolve(0),
      mine.term ? listMemberAgenda(mine.term.id) : Promise.resolve([]),
      mine.term ? getPersonPermanence(actor.personId, mine.term) : Promise.resolve(null),
      loadTodo(actor.personId, mine.term?.id ?? null, participationAllowed),
      // La meta colectiva más cercana a cumplirse (ADR-177 regla 1): una suma sin nombres.
      listActiveGoals(
        mine.committees.map((item) => item.committeeId),
        dayKeyFor(new Date()),
      ),
      mine.term ? listTeamParticipations([actor.personId], mine.term.id) : null,
      nextChallengeTerm ? nextChallengeForMember(actor.personId, nextChallengeTerm.id) : null,
    ]);
  const goal = goals[0];
  const committeeNames = new Map(
    mine.committees.map((item) => [item.committeeId, item.committeeName]),
  );
  const pendingSteps = steps.filter((step) => !step.doneAt);
  const doneSteps = steps.filter((step) => step.doneAt);
  const allDone = steps.length > 0 && pendingSteps.length === 0;
  const [siguiente] = agendaItems(ocasiones, editions);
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
    saldo,
    permanence,
    todo,
    goal,
    committeeNames,
    teams,
    pendingSteps,
    doneSteps,
    allDone,
    siguiente,
    nextChallengeTerm,
    nextChallenge,
    showPermanence,
  };
}
