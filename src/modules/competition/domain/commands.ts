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
import { createTeam, issueTeamCodes, setTeamStatus, updateTeam } from "./teams";

// Comandos de The Games (ADR-089, ADR-091): cada uno corre en runCommand con auditoría e IP. Quién
// puede llamarlos lo decide src/app, y el dominio lo relee dentro de la transacción (ADR-072).

/** El comando en su transacción, con el actor por delante. */
function asCommand<Args extends unknown[], Result>(
  command: (ctx: CommandContext, actor: CompetitionActor, ...args: Args) => Promise<Result>,
) {
  return (actor: CompetitionActor, ...args: Args): Promise<Result> =>
    runCommand(actor, (ctx) => command(ctx, actor, ...args));
}

export const createCompetitionAs = asCommand(createCompetition);
export const updateCompetitionSettingsAs = asCommand(updateCompetitionSettings);
export const setCompetitionStatusAs = asCommand(setCompetitionStatus);

export const createTeamAs = asCommand(createTeam);
export const updateTeamAs = asCommand(updateTeam);
export const setTeamStatusAs = asCommand(setTeamStatus);
export const issueTeamCodesAs = asCommand(issueTeamCodes);

export const importCaptainsAs = asCommand(importCaptains);
export const setCaptainsVisibilityAs = asCommand(setCaptainsVisibility);
export const clearCaptainsAs = asCommand(clearCaptains);
export const setStandingsVisibilityAs = asCommand(setStandingsVisibility);

export const saveBaseAs = asCommand(saveBase);
export const assignStaffAs = asCommand(assignStaff);
export const removeStaffAs = asCommand(removeStaff);
export const removeSupportAs = asCommand(removeSupport);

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

export const createAnnouncementAs = asCommand(createAnnouncement);
export const setAnnouncementActiveAs = asCommand(setAnnouncementActive);

export const createExtraAs = asCommand(createExtra);
export const setExtraPointsAs = asCommand(setExtraPoints);
export const importJuryScoresAs = asCommand(importJuryScores);
export const removeJuryScoresAs = asCommand(removeJuryScores);
export const setRubricScoresAs = asCommand(setRubricScores);
export const addAdjustmentAs = asCommand(addAdjustment);

export const generateDayScheduleAs = asCommand(generateDaySchedule);
export const importDayScheduleAs = asCommand(importDaySchedule);
export const deleteDayScheduleAs = asCommand(deleteDaySchedule);
export const saveRotationMatchupsAs = asCommand(saveRotationMatchups);
export const startRotationAs = asCommand(startRotation);
export const adjustRotationTimerAs = asCommand(adjustRotationTimer);
export const closeRotationAs = asCommand(closeRotation);
export const advanceRotationAs = asCommand(advanceRotation);

export const recordResultAs = asCommand(recordResult);
export const startMatchupAs = asCommand(startMatchup);
export const voidResultAs = asCommand(voidResult);

export const grantStartingCreditsAs = asCommand(grantStartingCredits);
export const createMarketAs = asCommand(createMarket);
export const setMarketOpenAs = asCommand(setMarketOpen);
export const placeBetAs = asCommand(placeBet);
export const resolveMarketAs = asCommand(resolveMarket);
export const cancelMarketAs = asCommand(cancelMarket);

// Hub de capitanes (ADR-096): el actor no es una persona, solo lleva la IP para la auditoría.
export const enterHubAs = (
  actor: Actor,
  code: string,
  accept: number | null = null,
): Promise<EnterHubResult> => runCommand(actor, (ctx) => enterHub(ctx, code, accept));
export const placeHubBetAs = (actor: Actor, session: HubSession, input: HubBetInput) =>
  runCommand(actor, (ctx) => placeHubBet(ctx, session, input));

export const importPowerGrantsAs = asCommand(importPowerGrants);
export const addPowerGrantAs = asCommand(addPowerGrant);
export const deliverPowerGrantsAs = asCommand(deliverPowerGrants);
export const voidPowerGrantAs = asCommand(voidPowerGrant);
export const declarePowerAs = asCommand(declarePower);
export const revertPowerUseAs = asCommand(revertPowerUse);
