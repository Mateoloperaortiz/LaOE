import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { findMembersByEmails, listMemberRefsByStatus } from "@/modules/people";
import type { CompetitionActor } from "./access";
import { createAnnouncement, setAnnouncementActive } from "./announcements";
import { saveBase } from "./bases";
import { clearCaptains, importCaptains, setCaptainsVisibility } from "./captains";
import { assignStaff, removeStaff, removeSupport } from "./crew";
import { deleteDaySchedule, generateDaySchedule, saveRotationMatchups } from "./day-schedule";
import { addAdjustment, createExtra, setExtraPoints, setRubricScores } from "./extras";
import { type EnterHubResult, enterHub } from "./hub";
import type { HubSession } from "./hub-pure";
import { importJuryScores, removeJuryScores } from "./jury";
import {
  cancelMarket,
  createMarket,
  grantStartingCredits,
  type HubBetInput,
  placeBet,
  placeHubBet,
  resolveMarket,
  setMarketOpen,
} from "./markets";
import {
  addPowerGrant,
  declarePower,
  deliverPowerGrants,
  importPowerGrants,
  revertPowerUse,
  voidPowerGrant,
} from "./powers";
import { recordResult, startMatchup, voidResult } from "./results";
import { adjustRotationTimer, advanceRotation, closeRotation, startRotation } from "./rotations";
import { importDaySchedule } from "./schedule-import";
import {
  createCompetition,
  setCompetitionStatus,
  setStandingsVisibility,
  updateCompetitionSettings,
} from "./setup";
import {
  type ImportStaffInput,
  type ImportStaffResult,
  importStaffSheet,
  staffSheetEmails,
} from "./staff-import";
import { type StaffDirectory, SUPPORT_STATUSES } from "./staff-import-pure";
import { createTeam, issueTeamCodes, setTeamStatus } from "./teams";

// Comandos de The Games (ADR-089, ADR-091): cada uno corre en runCommand con auditoría e IP. Quién
// puede llamarlos lo decide src/app, y el dominio lo relee dentro de la transacción (ADR-072).

/** Como `asCommand`, para los comandos que además reciben el `CompetitionActor` con su `isAdmin`. */
function asCompetitionCommand<Args extends unknown[], Result>(
  command: (ctx: CommandContext, actor: CompetitionActor, ...args: Args) => Promise<Result>,
) {
  return (actor: CompetitionActor, ...args: Args): Promise<Result> =>
    runCommand(actor, (ctx) => command(ctx, actor, ...args));
}

export const createCompetitionAs = asCompetitionCommand(createCompetition);
export const updateCompetitionSettingsAs = asCompetitionCommand(updateCompetitionSettings);
export const setCompetitionStatusAs = asCompetitionCommand(setCompetitionStatus);

export const createTeamAs = asCompetitionCommand(createTeam);
export const setTeamStatusAs = asCompetitionCommand(setTeamStatus);
export const issueTeamCodesAs = asCompetitionCommand(issueTeamCodes);

export const importCaptainsAs = asCompetitionCommand(importCaptains);
export const setCaptainsVisibilityAs = asCompetitionCommand(setCaptainsVisibility);
export const clearCaptainsAs = asCompetitionCommand(clearCaptains);
export const setStandingsVisibilityAs = asCompetitionCommand(setStandingsVisibility);

export const saveBaseAs = asCompetitionCommand(saveBase);
export const assignStaffAs = asCompetitionCommand(assignStaff);
export const removeStaffAs = asCompetitionCommand(removeStaff);
export const removeSupportAs = asCompetitionCommand(removeSupport);

/** Revisa o guarda el personal de una jornada desde la hoja del GAP (ADR-101). Los miembros que
 *  pueden quedar se leen antes de la transacción; dentro, el dominio relee la membresía de quien entra. */
export async function importStaffSheetAs(
  actor: CompetitionActor,
  competitionId: string,
  input: ImportStaffInput,
): Promise<ImportStaffResult> {
  const [members, byEmail] = await Promise.all([
    listMemberRefsByStatus(SUPPORT_STATUSES),
    findMembersByEmails(staffSheetEmails(input.text)),
  ]);
  const directory: StaffDirectory = {
    members: members
      .filter((member) => !member.anonymized)
      .map((member) => ({ id: member.personId, fullName: member.fullName, status: member.status })),
    byEmail,
  };
  return runCommand(actor, (ctx) => importStaffSheet(ctx, actor, competitionId, input, directory));
}

export const createAnnouncementAs = asCompetitionCommand(createAnnouncement);
export const setAnnouncementActiveAs = asCompetitionCommand(setAnnouncementActive);

export const createExtraAs = asCompetitionCommand(createExtra);
export const setExtraPointsAs = asCompetitionCommand(setExtraPoints);
export const importJuryScoresAs = asCompetitionCommand(importJuryScores);
export const removeJuryScoresAs = asCompetitionCommand(removeJuryScores);
export const setRubricScoresAs = asCompetitionCommand(setRubricScores);
export const addAdjustmentAs = asCompetitionCommand(addAdjustment);

export const generateDayScheduleAs = asCompetitionCommand(generateDaySchedule);
export const importDayScheduleAs = asCompetitionCommand(importDaySchedule);
export const deleteDayScheduleAs = asCompetitionCommand(deleteDaySchedule);
export const saveRotationMatchupsAs = asCompetitionCommand(saveRotationMatchups);
export const startRotationAs = asCompetitionCommand(startRotation);
export const adjustRotationTimerAs = asCompetitionCommand(adjustRotationTimer);
export const closeRotationAs = asCompetitionCommand(closeRotation);
export const advanceRotationAs = asCompetitionCommand(advanceRotation);

export const recordResultAs = asCompetitionCommand(recordResult);
export const startMatchupAs = asCompetitionCommand(startMatchup);
export const voidResultAs = asCompetitionCommand(voidResult);

export const grantStartingCreditsAs = asCompetitionCommand(grantStartingCredits);
export const createMarketAs = asCompetitionCommand(createMarket);
export const setMarketOpenAs = asCompetitionCommand(setMarketOpen);
export const placeBetAs = asCompetitionCommand(placeBet);
export const resolveMarketAs = asCompetitionCommand(resolveMarket);
export const cancelMarketAs = asCompetitionCommand(cancelMarket);

// Hub de capitanes (ADR-096): el actor no es una persona, solo lleva la IP para la auditoría.
export const enterHubAs = (
  actor: Actor,
  code: string,
  accept: number | null = null,
): Promise<EnterHubResult> => runCommand(actor, (ctx) => enterHub(ctx, code, accept));
export const placeHubBetAs = (actor: Actor, session: HubSession, input: HubBetInput) =>
  runCommand(actor, (ctx) => placeHubBet(ctx, session, input));

export const importPowerGrantsAs = asCompetitionCommand(importPowerGrants);
export const addPowerGrantAs = asCompetitionCommand(addPowerGrant);
export const deliverPowerGrantsAs = asCompetitionCommand(deliverPowerGrants);
export const voidPowerGrantAs = asCompetitionCommand(voidPowerGrant);
export const declarePowerAs = asCompetitionCommand(declarePower);
export const revertPowerUseAs = asCompetitionCommand(revertPowerUse);
