import "server-only";
import { z } from "zod";
import { formChecked, formOptional, formText } from "@/app/_lib/form";
import {
  ANNOUNCEMENT_LEVELS,
  addAdjustmentAs,
  addPowerGrantAs,
  adjustRotationTimerAs,
  advanceRotationAs,
  assignStaffAs,
  BASE_KINDS,
  COMPETITION_STATUSES,
  type CompetitionActor,
  cancelMarketAs,
  clearCaptainsAs,
  closeRotationAs,
  createAnnouncementAs,
  createExtraAs,
  createMarketAs,
  createTeamAs,
  deleteDayScheduleAs,
  deliverPowerGrantsAs,
  EXTRA_KINDS,
  generateDayScheduleAs,
  getRotation,
  grantStartingCreditsAs,
  OUTCOMES,
  POWER_TYPES,
  placeBetAs,
  recordResultAs,
  removeJuryScoresAs,
  removeStaffAs,
  removeSupportAs,
  resolveMarketAs,
  revertPowerUseAs,
  SCHEDULE_ISSUE_KINDS,
  type ScheduleIssue,
  STAFF_ROLES,
  saveBaseAs,
  saveRotationMatchupsAs,
  setAnnouncementActiveAs,
  setCaptainsVisibilityAs,
  setCompetitionStatusAs,
  setExtraPointsAs,
  setMarketOpenAs,
  setRubricScoresAs,
  setStandingsVisibilityAs,
  setTeamStatusAs,
  startRotationAs,
  TEAM_STATUSES,
  updateCompetitionSettingsAs,
  voidPowerGrantAs,
  voidResultAs,
} from "@/modules/competition";
import { t, tLabels } from "@/shared/copy";
import { bogotaInputToUtc } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { generatedIdSchema } from "@/shared/lib/record-id";

// Las operaciones del panel del operador (ADR-089): lo que cada formulario manda en `operation`, con
// el comando que la atiende. `competitionAction` comprueba el rol antes de llegar acá.

export const outcomeSchema = z.enum(OUTCOMES);

/** El parámetro con el que se vuelve a la pantalla. Sin él, la operación solo quedó guardada. */
type ReturnNotice = [param: "aviso" | "error", text: string];
type Operation = (
  actor: CompetitionActor,
  id: string,
  form: FormData,
) => Promise<ReturnNotice> | Promise<ReturnNotice | undefined> | Promise<void>;

const nullable = (form: FormData, name: string) => formOptional(form, name) ?? null;
const numeric = (form: FormData, name: string) => Number(formText(form, name));
const idOf = (form: FormData, name: string) => generatedIdSchema.parse(formText(form, name));

/** Un resumen legible de los problemas del validador, para la vuelta con `?error=`. */
function describeIssues(issues: readonly ScheduleIssue[]): string {
  const labels = tLabels("T-2841", SCHEDULE_ISSUE_KINDS);
  const kinds = [...new Set(issues.map((issue) => issue.kind))];
  return kinds.map((kind) => labels[kind] ?? kind).join(" · ");
}

type MatchupDraft = { id: string; baseId: string; teamAId: string; teamBId: string };

/** Guarda los enfrentamientos de una rotación después de que `edit` cambie el elegido. */
async function editMatchups(
  actor: CompetitionActor,
  id: string,
  form: FormData,
  edit: (chosen: MatchupDraft, rows: MatchupDraft[]) => void,
): Promise<ReturnNotice | undefined> {
  const rotationId = idOf(form, "rotationId");
  const rotation = await getRotation(id, rotationId);
  if (!rotation) throw new DomainError(t("T-2764"));
  const rows = rotation.matchups.map((matchup) => ({
    id: matchup.id,
    baseId: matchup.base.id,
    teamAId: matchup.teamA.id,
    teamBId: matchup.teamB.id,
  }));
  const chosen = rows.find((row) => row.id === formText(form, "matchupId"));
  if (!chosen) throw new DomainError(t("T-2764"));
  edit(chosen, rows);
  const result = await saveRotationMatchupsAs(actor, id, rotationId, {
    matchups: rows.map(({ baseId, teamAId, teamBId }) => ({ baseId, teamAId, teamBId })),
    confirmWarnings: formChecked(form, "confirmWarnings"),
  });
  if (result.saved) return;
  const issues = result.report.errors.length ? result.report.errors : result.newWarnings;
  return ["error", `${t("T-2776")} ${describeIssues(issues)}`];
}

export const OPERATIONS = {
  settings: async (actor, id, form) => {
    await updateCompetitionSettingsAs(actor, id, {
      name: formText(form, "name"),
      firstDayOn: nullable(form, "firstDayOn"),
      secondDayOn: nullable(form, "secondDayOn"),
      registrationFormId: nullable(form, "registrationFormId"),
      bettingEnabled: formChecked(form, "bettingEnabled"),
      startingCredits: formText(form, "startingCredits") ? numeric(form, "startingCredits") : null,
      allowSelfBet: formChecked(form, "allowSelfBet"),
    });
  },
  status: async (actor, id, form) => {
    const status = z.enum(COMPETITION_STATUSES).parse(formText(form, "status"));
    await setCompetitionStatusAs(actor, id, status);
  },
  "create-team": async (actor, id, form) => {
    await createTeamAs(actor, id, {
      number: numeric(form, "number"),
      name: formText(form, "name"),
      color: nullable(form, "color"),
      submissionId: nullable(form, "submissionId"),
    });
  },
  "team-status": async (actor, id, form) => {
    const status = z.enum(TEAM_STATUSES).parse(formText(form, "status"));
    await setTeamStatusAs(actor, id, idOf(form, "teamId"), status);
  },
  "captains-visibility": async (actor, id, form) => {
    await setCaptainsVisibilityAs(actor, id, formText(form, "visible") === "1");
  },
  "clear-captains": async (actor, id) => {
    await clearCaptainsAs(actor, id);
  },
  "standings-visibility": async (actor, id, form) => {
    await setStandingsVisibilityAs(actor, id, formText(form, "visible") === "1");
  },
  "save-base": async (actor, id, form) => {
    await saveBaseAs(actor, id, nullable(form, "baseId"), {
      day: numeric(form, "day"),
      // La pantalla cuenta desde 1; el dominio, desde 0.
      orderIndex: numeric(form, "orderIndex") - 1,
      name: formText(form, "name"),
      kind: z.enum(BASE_KINDS).parse(formText(form, "kind")),
      location: nullable(form, "location"),
    });
  },
  "assign-staff": async (actor, id, form) => {
    await assignStaffAs(actor, id, {
      personId: formText(form, "personId"),
      role: z.enum(STAFF_ROLES).parse(formText(form, "role")),
      baseId: nullable(form, "baseId"),
    });
  },
  "remove-staff": async (actor, id, form) => {
    await removeStaffAs(actor, id, idOf(form, "staffId"));
  },
  "remove-support": async (actor, id, form) => {
    await removeSupportAs(actor, id, idOf(form, "supportId"));
  },
  "generate-day": async (actor, id, form) => {
    await generateDayScheduleAs(actor, id, {
      day: numeric(form, "day"),
      rotations: numeric(form, "rotations"),
      plannedMinutes: numeric(form, "plannedMinutes"),
    });
  },
  "delete-day": async (actor, id, form) => {
    await deleteDayScheduleAs(actor, id, numeric(form, "day"));
  },
  "start-rotation": async (actor, id, form) => {
    await startRotationAs(actor, id, idOf(form, "rotationId"));
  },
  "close-rotation": async (actor, id, form) => {
    await closeRotationAs(actor, id, idOf(form, "rotationId"));
  },
  "advance-rotation": async (actor, id) => {
    await advanceRotationAs(actor, id);
  },
  "adjust-timer": async (actor, id, form) => {
    const rotationId = idOf(form, "rotationId");
    const delta = z.coerce.number().int().parse(formText(form, "deltaSeconds"));
    await adjustRotationTimerAs(actor, id, rotationId, delta);
  },
  "swap-bases": (actor, id, form) =>
    editMatchups(actor, id, form, (chosen, rows) => {
      const other = rows.find((row) => row.id === formText(form, "otherMatchupId"));
      if (!other || other.id === chosen.id) throw new DomainError(t("T-2764"));
      [chosen.baseId, other.baseId] = [other.baseId, chosen.baseId];
    }),
  "edit-matchup": (actor, id, form) =>
    editMatchups(actor, id, form, (chosen) => {
      chosen.baseId = formText(form, "baseId") || chosen.baseId;
      chosen.teamAId = formText(form, "teamAId") || chosen.teamAId;
      chosen.teamBId = formText(form, "teamBId") || chosen.teamBId;
    }),
  "record-result": async (actor, id, form) => {
    await recordResultAs(actor, id, {
      matchupId: formText(form, "matchupId"),
      outcome: outcomeSchema.parse(formText(form, "outcome")),
      notes: formText(form, "notes"),
    });
  },
  "void-result": async (actor, id, form) => {
    await voidResultAs(actor, id, idOf(form, "matchupId"));
  },
  "create-extra": async (actor, id, form) => {
    await createExtraAs(actor, id, {
      name: formText(form, "name"),
      day: numeric(form, "day"),
      kind: z.enum(EXTRA_KINDS).parse(formText(form, "kind") || "DIRECT"),
    });
  },
  "remove-jury": async (actor, id, form) => {
    await removeJuryScoresAs(actor, id, {
      extraId: formText(form, "extraId"),
      judge: formText(form, "judge"),
    });
  },
  "rubric-scores": async (actor, id, form) => {
    await setRubricScoresAs(actor, id, {
      extraId: formText(form, "extraId"),
      teamId: formText(form, "teamId"),
      scores: form.getAll("scores").map((value) => Number(String(value).trim())),
    });
  },
  "extra-points": async (actor, id, form) => {
    await setExtraPointsAs(actor, id, {
      extraId: formText(form, "extraId"),
      teamId: formText(form, "teamId"),
      total: numeric(form, "total"),
    });
  },
  adjustment: async (actor, id, form) => {
    await addAdjustmentAs(actor, id, {
      teamId: formText(form, "teamId"),
      day: numeric(form, "day"),
      points: numeric(form, "points"),
      reason: formText(form, "reason"),
    });
  },
  announce: async (actor, id, form) => {
    await createAnnouncementAs(actor, id, {
      message: formText(form, "message"),
      level: z.enum(ANNOUNCEMENT_LEVELS).parse(formText(form, "level")),
    });
  },
  "announcement-active": async (actor, id, form) => {
    const active = formText(form, "active") === "true";
    await setAnnouncementActiveAs(actor, id, idOf(form, "announcementId"), active);
  },
  "grant-credits": async (actor, id) => {
    await grantStartingCreditsAs(actor, id);
  },
  "create-market": async (actor, id, form) => {
    const closesAt = formText(form, "closesAt");
    await createMarketAs(actor, id, {
      title: formText(form, "title"),
      teamIds: form.getAll("teamIds").map(String),
      closesAt: closesAt ? bogotaInputToUtc(closesAt) : null,
    });
  },
  "market-open": async (actor, id, form) => {
    await setMarketOpenAs(actor, id, idOf(form, "marketId"), true);
  },
  "market-close": async (actor, id, form) => {
    await setMarketOpenAs(actor, id, idOf(form, "marketId"), false);
  },
  "market-cancel": async (actor, id, form) => {
    await cancelMarketAs(actor, id, idOf(form, "marketId"));
  },
  "market-resolve": async (actor, id, form) => {
    await resolveMarketAs(actor, id, idOf(form, "marketId"), idOf(form, "winnerTeamId"));
  },
  "place-bet": async (actor, id, form) => {
    const result = await placeBetAs(actor, id, {
      marketId: formText(form, "marketId"),
      teamId: formText(form, "teamId"),
      pickTeamId: formText(form, "pickTeamId"),
      stake: numeric(form, "stake"),
      code: formText(form, "code"),
    });
    return result.ok
      ? ["aviso", t("T-2874", { saldo: result.balance })]
      : ["error", result.message];
  },
  "add-power": async (actor, id, form) => {
    await addPowerGrantAs(actor, id, {
      teamId: formText(form, "teamId"),
      power: z.enum(POWER_TYPES).parse(formText(form, "power")),
      day: numeric(form, "day"),
      delivered: formChecked(form, "delivered"),
    });
  },
  // Repetir la orden no cambia nada: solo se entregan las que faltaban.
  "deliver-powers": async (actor, id, form) => {
    await deliverPowerGrantsAs(actor, id, {
      day: numeric(form, "day"),
      teamId: formOptional(form, "teamId"),
      grantId: formOptional(form, "grantId"),
    });
  },
  "void-power": async (actor, id, form) => {
    await voidPowerGrantAs(actor, id, {
      grantId: formText(form, "grantId"),
      reason: formText(form, "reason"),
    });
  },
  "revert-power-use": async (actor, id, form) => {
    await revertPowerUseAs(actor, id, {
      useId: formText(form, "useId"),
      reason: formText(form, "reason"),
    });
  },
} satisfies Record<string, Operation>;

export type OperationName = keyof typeof OPERATIONS;
