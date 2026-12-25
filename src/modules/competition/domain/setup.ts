import { eq } from "drizzle-orm";
import { z } from "zod";
import { duplicateError } from "@/db/errors";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { getEdition } from "@/modules/events";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { competition } from "../schema";
import { assertOperator, type CompetitionActor } from "./access";
import { idField, lockedCompetition, openCompetition, purgeCaptains } from "./command-scope";

// Preparación de The Games (ADR-089): la competencia, sus equipos y códigos, bases, personal,
// anuncios, competencias extra y ajustes. Cada comando recibe el alcance `competitionId` y relee
// quién opera dentro de la transacción (ADR-072).

// --- Competencia ---------------------------------------------------------------------------------

const competitionInputSchema = z.object({
  editionId: idField,
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  isRehearsal: z.coerce.boolean().default(false),
});
type CompetitionInput = z.input<typeof competitionInputSchema>;

export async function createCompetition(
  ctx: CommandContext,
  actor: CompetitionActor,
  raw: CompetitionInput,
): Promise<{ id: string }> {
  if (!actor.isAdmin) throw new DomainError(t("T-2765"));
  const input = competitionInputSchema.parse(raw);
  if (!(await getEdition(input.editionId))) throw new DomainError(t("T-2764"), "editionId");
  try {
    const row = await writtenRow(
      ctx.tx.insert(competition).values(input).returning({ id: competition.id }),
    );
    await ctx.audit({
      action: "competition.create",
      entityType: "competition",
      entityId: row.id,
      after: input,
    });
    return row;
  } catch (error) {
    throw duplicateError(error, "competition_slug_unique", t("T-2798"), "slug");
  }
}

const competitionSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  firstDayOn: z.iso.date().nullable().default(null),
  secondDayOn: z.iso.date().nullable().default(null),
  registrationFormId: idField.nullable().default(null),
  bettingEnabled: z.coerce.boolean().default(false),
  startingCredits: z.coerce.number().int().min(0).max(1_000_000).nullable().default(null),
  allowSelfBet: z.coerce.boolean().default(false),
});
type CompetitionSettingsInput = z.input<typeof competitionSettingsSchema>;

export async function updateCompetitionSettings(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: CompetitionSettingsInput,
): Promise<void> {
  const before = await openCompetition(ctx, actor, competitionId);
  const input = competitionSettingsSchema.parse(raw);
  await ctx.tx.update(competition).set(input).where(eq(competition.id, competitionId));
  await ctx.audit({
    action: "competition.settings",
    entityType: "competition",
    entityId: competitionId,
    before,
    after: input,
  });
}

export const COMPETITION_STATUSES = ["DRAFT", "LIVE", "FINISHED", "ARCHIVED"] as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];

/** Abrir, cerrar o archivar. Reabrir una cerrada es de ADMIN. */
export async function setCompetitionStatus(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  status: CompetitionStatus,
): Promise<void> {
  const row = await lockedCompetition(ctx, competitionId);
  await assertOperator(actor, competitionId, ctx.tx);
  const closed = row.status === "FINISHED" || row.status === "ARCHIVED";
  if (closed && (status === "DRAFT" || status === "LIVE") && !actor.isAdmin) {
    throw new DomainError(t("T-2793"));
  }
  if (row.status === status) return;
  const archiving = status === "ARCHIVED";
  await ctx.tx
    .update(competition)
    .set(archiving ? { status, showCaptains: false } : { status })
    .where(eq(competition.id, competitionId));
  await ctx.audit({
    action: "competition.status",
    entityType: "competition",
    entityId: competitionId,
    before: { status: row.status },
    after: { status },
  });
  // Archivar borra los capitanes y apaga su vitrina; la auditoría solo cuenta.
  if (archiving) {
    const removed = await purgeCaptains(ctx, competitionId);
    if (removed > 0 || row.showCaptains) {
      await ctx.audit({
        action: "competition.captains.clear",
        entityType: "competition",
        entityId: competitionId,
        before: { showCaptains: row.showCaptains },
        after: { captains: removed, showCaptains: false, reason: "ARCHIVED" },
      });
    }
  }
}

/** ADR-107: la Dirección oculta la tabla pública mientras se juega y la vuelve a mostrar. */
export async function setStandingsVisibility(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  visible: boolean,
): Promise<void> {
  const row = await lockedCompetition(ctx, competitionId);
  await assertOperator(actor, competitionId, ctx.tx);
  if (row.showStandings === visible) return;
  await ctx.tx
    .update(competition)
    .set({ showStandings: visible })
    .where(eq(competition.id, competitionId));
  await ctx.audit({
    action: "competition.standings.visibility",
    entityType: "competition",
    entityId: competitionId,
    before: { showStandings: row.showStandings },
    after: { showStandings: visible },
  });
}
