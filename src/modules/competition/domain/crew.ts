import { eq } from "drizzle-orm";
import { z } from "zod";
import { isUniqueViolation } from "@/db/errors";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { isOperative } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  competitionBase,
  competitionStaff,
  competitionStaffRole,
  competitionSupport,
  competitionSupportRole,
} from "../schema";
import type { CompetitionActor } from "./access";
import { assertDirector, idField, inCompetition, openCompetition } from "./command-scope";

export const STAFF_ROLES = competitionStaffRole.enumValues;
/** Las funciones de apoyo, en el orden en que se muestran. */
export const SUPPORT_ROLES = competitionSupportRole.enumValues;

const staffInputSchema = z.object({
  personId: idField,
  role: z.enum(STAFF_ROLES),
  baseId: idField.nullable().default(null),
});
type StaffInput = z.input<typeof staffInputSchema>;

/** Los operadores los asignan ADMIN o la Dirección; a los jueces, cualquier operador. */
export async function assignStaff(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: StaffInput,
): Promise<{ id: string }> {
  const row = await openCompetition(ctx, actor, competitionId);
  const input = staffInputSchema.parse(raw);
  if (input.role === "OPERATOR") await assertDirector(ctx, actor, row.editionId);
  const baseId = input.role === "JUDGE" ? input.baseId : null;
  if (input.role === "JUDGE") {
    const [base] = baseId
      ? await ctx.tx
          .select({ id: competitionBase.id })
          .from(competitionBase)
          .where(inCompetition(competitionBase, competitionId, baseId))
          .limit(1)
      : [];
    if (!base) throw new DomainError(t("T-2764"), "baseId");
  }
  if (!(await isOperative(input.personId, ctx.tx))) {
    throw new DomainError(t("T-2796"), "personId");
  }
  try {
    const staff = await writtenRow(
      ctx.tx
        .insert(competitionStaff)
        .values({
          competitionId,
          personId: input.personId,
          role: input.role,
          baseId,
          createdById: actor.personId,
        })
        .returning({ id: competitionStaff.id }),
    );
    await ctx.audit({
      action: "competition.staff.assign",
      entityType: "competition_staff",
      entityId: staff.id,
      after: { personId: input.personId, role: input.role, baseId },
    });
    return staff;
  } catch (error) {
    if (
      isUniqueViolation(error, "competition_staff_operator_unique") ||
      isUniqueViolation(error, "competition_staff_judge_unique")
    ) {
      throw new DomainError(t("T-2797"), "personId");
    }
    throw error;
  }
}

export async function removeStaff(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  staffId: string,
): Promise<void> {
  const row = await openCompetition(ctx, actor, competitionId);
  const before = await requireRow(
    ctx.tx
      .select()
      .from(competitionStaff)
      .where(inCompetition(competitionStaff, competitionId, staffId))
      .limit(1),
    t("T-2764"),
  );
  if (before.role === "OPERATOR") await assertDirector(ctx, actor, row.editionId);
  await ctx.tx.delete(competitionStaff).where(eq(competitionStaff.id, staffId));
  await ctx.audit({
    action: "competition.staff.remove",
    entityType: "competition_staff",
    entityId: staffId,
    before,
  });
}

/** Quita a alguien del apoyo de una base (ADR-101). Lo hace cualquier operador: el apoyo no da
 *  acceso a nada. */
export async function removeSupport(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  supportId: string,
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  const before = await requireRow(
    ctx.tx
      .select()
      .from(competitionSupport)
      .where(inCompetition(competitionSupport, competitionId, supportId))
      .limit(1),
    t("T-2764"),
  );
  await ctx.tx.delete(competitionSupport).where(eq(competitionSupport.id, supportId));
  await ctx.audit({
    action: "competition.support.remove",
    entityType: "competition_support",
    entityId: supportId,
    before,
  });
}
