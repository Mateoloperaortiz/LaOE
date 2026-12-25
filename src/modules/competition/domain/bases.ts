import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { isUniqueViolation } from "@/db/errors";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { competitionBase, competitionMatchup, competitionPowerUse } from "../schema";
import type { CompetitionActor } from "./access";
import { dayField, inCompetition, openCompetition } from "./command-scope";
import { BASE_KINDS } from "./scoring-pure";

// --- Bases ---------------------------------------------------------------------------------------

const baseInputSchema = z.object({
  day: dayField,
  orderIndex: z.coerce.number().int().min(0).max(99),
  name: z.string().trim().min(1).max(60),
  kind: z.enum(BASE_KINDS).default("NORMAL"),
  location: z.string().trim().max(120).nullable().default(null),
});
type BaseInput = z.input<typeof baseInputSchema>;

/** Una base con enfrentamientos no cambia de jornada, y una con poderes registrados no pasa a inflable
 *  (ADR-098): cambiaría el efecto de lo que ya se declaró. */
async function assertBaseChange(
  ctx: CommandContext,
  before: typeof competitionBase.$inferSelect,
  input: z.output<typeof baseInputSchema>,
): Promise<void> {
  if (before.day !== input.day) {
    const [used] = await ctx.tx
      .select({ id: competitionMatchup.id })
      .from(competitionMatchup)
      .where(eq(competitionMatchup.baseId, before.id))
      .limit(1);
    if (used) throw new DomainError(t("T-2791"), "day");
  }
  if (before.kind === "NORMAL" && input.kind === "MACRO") {
    const [withPower] = await ctx.tx
      .select({ id: competitionPowerUse.id })
      .from(competitionPowerUse)
      .where(
        and(eq(competitionPowerUse.baseId, before.id), eq(competitionPowerUse.status, "ACTIVE")),
      )
      .limit(1);
    if (withPower) throw new DomainError(t("T-3059"), "kind");
  }
}

export async function saveBase(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  baseId: string | null,
  raw: BaseInput,
): Promise<{ id: string }> {
  await openCompetition(ctx, actor, competitionId);
  const input = baseInputSchema.parse(raw);
  try {
    if (baseId) {
      const before = await requireRow(
        ctx.tx
          .select()
          .from(competitionBase)
          .where(inCompetition(competitionBase, competitionId, baseId))
          .limit(1),
        t("T-2764"),
      );
      await assertBaseChange(ctx, before, input);
      await ctx.tx.update(competitionBase).set(input).where(eq(competitionBase.id, baseId));
      await ctx.audit({
        action: "competition.base.update",
        entityType: "competition_base",
        entityId: baseId,
        before,
        after: input,
      });
      return { id: baseId };
    }
    const row = await writtenRow(
      ctx.tx
        .insert(competitionBase)
        .values({ competitionId, ...input })
        .returning({ id: competitionBase.id }),
    );
    await ctx.audit({
      action: "competition.base.create",
      entityType: "competition_base",
      entityId: row.id,
      after: input,
    });
    return row;
  } catch (error) {
    if (
      isUniqueViolation(error, "competition_base_order_unique") ||
      isUniqueViolation(error, "competition_base_name_unique")
    ) {
      throw new DomainError(t("T-2769", { dia: input.day }), "name");
    }
    throw error;
  }
}
