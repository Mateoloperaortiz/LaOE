import "server-only";

import { collectOwnAvailabilityData } from "@/modules/availability";
import { collectOwnCommsData, getPreferences, listSubscriptionsFor } from "@/modules/comms";
import { listStaffFor } from "@/modules/competition";
import { collectOwnMediaData } from "@/modules/content";
import { collectOwnCrmData } from "@/modules/crm";
import { collectOwnFormsData } from "@/modules/forms";
import {
  collectOwnIdentityData,
  getCarnetMetadata,
  listPermissionsFor,
  listSessionsFor,
} from "@/modules/identity";
import { collectOwnInventoryData } from "@/modules/inventory";
import {
  collectOwnParticipationData,
  listAchievementsForPerson,
  listBoostersFor,
  listColorRunsFor,
  listEvidenceFilesFor,
  listGame2048RunsFor,
  listGamerHistoryFor,
  listPanalGamesFor,
  listParticipationsForPerson,
  listPresenceHistoryFor,
  listRewardsForPerson,
  listSudokuRunsFor,
  listWordleGamesFor,
} from "@/modules/participation";
import { collectPersonalData } from "@/modules/people";
import { collectOwnPermanenceData } from "@/modules/permanence";
import { collectOwnAuditData } from "@/modules/system";
import { listPassesFor } from "@/modules/wallet";

/** Espera lecturas independientes y devuelve cada resultado con el nombre de la suya. */
async function readAll<T extends Record<string, Promise<unknown>>>(reads: T) {
  const results = await Promise.all(Object.values(reads));
  return Object.fromEntries(Object.keys(reads).map((name, index) => [name, results[index]])) as {
    [K in keyof T]: Awaited<T[K]>;
  };
}

function readModules(personId: string) {
  return readAll({
    comms: collectOwnCommsData(personId),
    crm: collectOwnCrmData(personId),
    forms: collectOwnFormsData(personId),
    participation: collectOwnParticipationData(personId),
    permanence: collectOwnPermanenceData(personId),
    identity: collectOwnIdentityData(personId),
    media: collectOwnMediaData(personId),
    availability: collectOwnAvailabilityData(personId),
    inventory: collectOwnInventoryData(personId),
    sessions: listSessionsFor(personId),
    permissions: listPermissionsFor(personId),
    preferences: getPreferences(personId),
    subscriptions: listSubscriptionsFor(personId),
    carnet: getCarnetMetadata(personId),
    passes: listPassesFor(personId),
    wordleGames: listWordleGamesFor(personId),
    game2048Runs: listGame2048RunsFor(personId),
    colorRuns: listColorRunsFor(personId),
    sudokuRuns: listSudokuRunsFor(personId),
    panalGames: listPanalGamesFor(personId),
    participations: listParticipationsForPerson(personId),
    evidenceFiles: listEvidenceFilesFor(personId),
    boosters: listBoostersFor(personId),
    achievements: listAchievementsForPerson(personId),
    rewards: listRewardsForPerson(personId),
    competitionStaff: listStaffFor(personId),
    gamerParticipations: listGamerHistoryFor(personId),
    presenceRecognitions: listPresenceHistoryFor(personId),
  });
}

type ModuleRecords = Awaited<ReturnType<typeof readModules>>;
type PersonRecord = NonNullable<Awaited<ReturnType<typeof collectPersonalData>>>;

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

/** Lo que es de la persona en cada entidad auditada: de ahí sale su historial de auditoría. */
function auditSubjects(personId: string, person: PersonRecord, own: ModuleRecords) {
  return {
    ...own.identity.auditSubjects,
    ...own.participation.auditSubjects,
    weekly_availability: [personId],
    meeting_availability: [personId],
    meeting_poll: ids(own.availability.data.meetingPolls),
    inventory_reservation: [...new Set(ids(own.inventory.data.inventoryReservations))],
    inventory_incident: ids(own.inventory.data.inventoryIncidents),
    person: [personId],
    notification_preference: [personId],
    calendar_token: [personId],
    carnet_token: [personId],
    media_asset: ids(own.media.data.mediaFiles),
    push_subscription: ids(own.subscriptions),
    membership: person.membership ? [person.membership.id] : [],
    consent: person.consents.flatMap((state) => ids(state.history)),
    sanction: ids(person.sanctions),
    appointment: ids(person.appointments),
    interaction: ids(own.crm.data.timeline),
    task: ids(own.crm.data.tasks),
    request: ids(own.crm.data.requests),
    recognition: ids(own.crm.data.recognitions),
    onboarding_progress: own.crm.data.onboarding.map(
      (row) => `${personId}:${row.termId}:${row.stepKey}`,
    ),
    card: ids(own.crm.data.cards),
    check_in: ids(own.participation.data.checkIns),
    point_entry: ids(own.participation.data.pointEntries),
    assembly_requirement: ids(own.participation.data.assemblyRequirements),
    occasion_survey_invite: ids(own.participation.data.surveyInvitations),
    presence_bonus: own.presenceRecognitions.bonuses.flatMap((row) => [
      row.id,
      `${personId}:${row.termId}:${row.weekKey}`,
    ]),
    permanence_decision: [
      ...new Set(own.permanence.data.permanenceDecisions.map((row) => `${row.termId}:${personId}`)),
    ],
    leader_score: own.permanence.data.leaderScores.map((row) => `${row.ruleId}:${personId}`),
    manual_credit: own.permanence.data.manualCredits.map((row) => `${row.ruleId}:${personId}`),
    permanence_bonus: ids(own.permanence.data.permanenceBonuses),
    work_group_membership: ids(own.permanence.data.workGroupMemberships),
    challenge_participation: ids(own.participations),
    achievement: ids(own.achievements),
    booster_item: ids(own.boosters),
    wordle_game: ids(own.wordleGames),
    game2048_run: ids(own.game2048Runs),
    sudoku_run: ids(own.sudokuRuns),
    color_run: ids(own.colorRuns),
    panal_game: ids(own.panalGames),
  };
}

/** Todo lo que cada módulo guarda del titular; `null` si la persona no existe. */
export async function readOwnRecords(personId: string) {
  const person = await collectPersonalData(personId);
  if (!person) return null;
  const modules = await readModules(personId);
  const audit = await collectOwnAuditData(auditSubjects(personId, person, modules));
  return { person, ...modules, audit };
}

export type OwnRecords = NonNullable<Awaited<ReturnType<typeof readOwnRecords>>>;
