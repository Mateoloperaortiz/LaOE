import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { isUniqueViolation } from "@/db/errors";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { getEnv } from "@/env";
import { getSubmission } from "@/modules/forms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { competitionTeam, competitionTeamStatus } from "../schema";
import type { CompetitionActor } from "./access";
import { generateTeamCode, hashTeamCode } from "./codes-pure";
import { idField, openCompetition, ownedTeam } from "./command-scope";

// --- Equipos -------------------------------------------------------------------------------------

const teamInputSchema = z.object({
  number: z.coerce.number().int().min(1).max(99),
  name: z.string().trim().min(1).max(60),
  color: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/)
    .nullable()
    .default(null),
  submissionId: idField.nullable().default(null),
});
type TeamInput = z.input<typeof teamInputSchema>;

function teamConflict(error: unknown, input: { number: number; name: string }): never {
  if (isUniqueViolation(error, "competition_team_number_unique")) {
    throw new DomainError(t("T-2766", { n: input.number }), "number");
  }
  if (isUniqueViolation(error, "competition_team_name_unique")) {
    throw new DomainError(t("T-2767", { nombre: input.name }), "name");
  }
  if (isUniqueViolation(error, "competition_team_submission_unique")) {
    throw new DomainError(t("T-2768"), "submissionId");
  }
  throw error;
}

/** Un equipo nuevo, a mano o a partir de una respuesta del formulario de inscripción. */
export async function createTeam(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: TeamInput,
): Promise<{ id: string }> {
  const row = await openCompetition(ctx, actor, competitionId);
  const input = teamInputSchema.parse(raw);
  if (input.submissionId) {
    const submission = await getSubmission(input.submissionId);
    if (!submission || !row.registrationFormId || submission.formId !== row.registrationFormId) {
      throw new DomainError(t("T-2768"), "submissionId");
    }
  }
  try {
    const team = await writtenRow(
      ctx.tx
        .insert(competitionTeam)
        .values({ competitionId, ...input })
        .returning({ id: competitionTeam.id }),
    );
    await ctx.audit({
      action: "competition.team.create",
      entityType: "competition_team",
      entityId: team.id,
      after: input,
    });
    return team;
  } catch (error) {
    teamConflict(error, input);
  }
}

const teamUpdateSchema = teamInputSchema.omit({ submissionId: true });
type TeamUpdateInput = z.input<typeof teamUpdateSchema>;

export async function updateTeam(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  teamId: string,
  raw: TeamUpdateInput,
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const before = await ownedTeam(ctx, competitionId, teamId);
  const input = teamUpdateSchema.parse(raw);
  try {
    await ctx.tx.update(competitionTeam).set(input).where(eq(competitionTeam.id, teamId));
  } catch (error) {
    teamConflict(error, input);
  }
  await ctx.audit({
    action: "competition.team.update",
    entityType: "competition_team",
    entityId: teamId,
    before: { number: before.number, name: before.name, color: before.color },
    after: input,
  });
}

export const TEAM_STATUSES = competitionTeamStatus.enumValues;

export async function setTeamStatus(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  teamId: string,
  status: (typeof TEAM_STATUSES)[number],
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const before = await ownedTeam(ctx, competitionId, teamId);
  if (before.status === status) return;
  await ctx.tx.update(competitionTeam).set({ status }).where(eq(competitionTeam.id, teamId));
  await ctx.audit({
    action: "competition.team.status",
    entityType: "competition_team",
    entityId: teamId,
    before: { status: before.status },
    after: { status },
  });
}

export interface IssuedCode {
  teamId: string;
  number: number;
  name: string;
  code: string;
}

/** Emite el código de los equipos activos (de todos, o solo de los que no tienen). El código en
 *  claro sale una sola vez de aquí; la base guarda solo el hash y la auditoría no lo lleva. */
export async function issueTeamCodes(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  onlyMissing: boolean,
): Promise<IssuedCode[]> {
  await openCompetition(ctx, actor, competitionId);
  const teams = await ctx.tx
    .select()
    .from(competitionTeam)
    .where(
      and(
        eq(competitionTeam.competitionId, competitionId),
        eq(competitionTeam.status, "ACTIVE"),
        onlyMissing ? isNull(competitionTeam.codeHash) : undefined,
      ),
    )
    .orderBy(competitionTeam.number);
  const secret = getEnv().SESSION_SECRET;
  const now = new Date();
  const issued: IssuedCode[] = [];
  for (const team of teams) {
    const code = generateTeamCode();
    await ctx.tx
      .update(competitionTeam)
      .set({
        codeHash: hashTeamCode(secret, team.id, code),
        codeIssuedAt: now,
        codeFailures: 0,
        codeLockedUntil: null,
      })
      .where(eq(competitionTeam.id, team.id));
    issued.push({ teamId: team.id, number: team.number, name: team.name, code });
  }
  await ctx.audit({
    action: "competition.team.codes",
    entityType: "competition",
    entityId: competitionId,
    after: { teams: issued.map((item) => item.number) },
  });
  return issued;
}
