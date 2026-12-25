import "server-only";
import { BOARDS } from "@/app/_lib/point-routes";
import { committeeEntries } from "@/app/_reads/committee-entries";
import {
  assemblyStatusFor,
  balanceFor,
  getPresenceStreak,
  levelCutoffsForTerm,
  levelFor,
  listBoostersFor,
  listEntriesFor,
  listThresholdRewardsFor,
  loadGamificationSettings,
  type MemberChallengeDetail,
  nextChallengeForMember,
  peopleBoards,
  rankCommittees,
  unseenBadgesFor,
} from "@/modules/participation";
import { getMembershipRef, listCommitteesByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";

async function topCommittees(termId: string) {
  const ranked = await rankCommittees(termId);
  const committees = await listCommitteesByIds(ranked.map((item) => item.row.committeeId));
  return committeeEntries(ranked, new Map(committees.map((item) => [item.id, item.name])));
}

/** GH Points en el semestre pedido, o en el actual, con uno de los tableros; `null` sin semestre. */
export async function loadPoints(
  personId: string,
  termId: string | null,
  requestedBoard: string | null,
) {
  const board = BOARDS.find((key) => key === requestedBoard) ?? "nuevos";
  const [terms, current, member, levels, { enabled }] = await Promise.all([
    listAllTerms(),
    getCurrentTerm(),
    getMembershipRef(personId),
    requireConfig("points.levels"),
    loadGamificationSettings(),
  ]);
  const term = terms.find((item) => item.id === termId) ?? current;
  if (!term) return null;
  // El puesto propio y el top 10 salen de los mismos tableros: se arman una vez por vista.
  const boards = peopleBoards(term.id);
  // «Tu próximo reto» es de quien tiene membresía, con la gamificación encendida.
  const showNextChallenge = enabled && member !== null;
  const [
    balance,
    entries,
    position,
    assemblies,
    streak,
    rewards,
    nextChallenge,
    unseen,
    committees,
    ranked,
  ] = await Promise.all([
    balanceFor(personId, term.id),
    listEntriesFor(personId, term.id),
    member ? boards.position(personId, member.firstTermId) : null,
    assemblyStatusFor(personId, term),
    getPresenceStreak(personId, term.id),
    listThresholdRewardsFor(personId, term.id),
    showNextChallenge ? nextChallengeForMember(personId, term.id) : null,
    enabled ? unseenBadgesFor(personId) : [],
    board === "comites" ? topCommittees(term.id) : [],
    board === "comites" ? [] : boards.rank(board === "nuevos" ? "NEW" : "VETERAN"),
  ]);
  const cutoffs = levelCutoffsForTerm(term, levels);
  return {
    terms,
    term,
    board,
    balance,
    level: levelFor(balance, cutoffs),
    cutoffs,
    entries,
    position,
    assemblies,
    streak,
    rewards,
    showNextChallenge,
    nextChallenge,
    unseen,
    committees,
    /** Los diez primeros con puntos. */
    people: ranked.filter((item) => item.total > 0).slice(0, 10),
  };
}

/** Los boosters para un reto: solo con premio, sin participación y antes de que cierre. */
export async function loadChallengeBoosters(personId: string, challenge: MemberChallengeDetail) {
  const { id, state, basePoints, participation } = challenge;
  const canBoost = (state === "OPEN" || state === "SCHEDULED") && basePoints > 0 && !participation;
  const boosters = canBoost ? await listBoostersFor(personId) : [];
  const available = boosters.filter((item) => item.state === "AVAILABLE");
  return {
    available,
    targeted: available.find((item) => item.target?.kind === "CHALLENGE" && item.target.id === id),
  };
}
