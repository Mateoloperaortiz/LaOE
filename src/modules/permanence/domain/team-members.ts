import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { requireRow } from "@/db/rows";
import { type Actor, runCommand, type Tx } from "@/db/tx";
import { getEventRef, isMacroeventSlug, listMacroevents } from "@/modules/events";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { groupBy } from "@/shared/lib/group-by";
import { workGroup, workGroupMembership } from "../schema";
import { evaluate, loadEvaluationContext } from "./evaluations";
import { addMembers, loadAddMembersContext } from "./groups";
import { isMacroeventGroup, MACROEVENT_GROUP_KINDS } from "./params";
import type { Evaluation } from "./permanence-types";
import { requestRecompute } from "./recompute";
import { macroeventAreas, TEAM_AREA_CODES, teamAreaLabel } from "./team-areas";

export const teamMemberInputSchema = z.object({
  personId: z.string().min(1),
  areas: z
    .array(z.enum(TEAM_AREA_CODES))
    .min(1)
    .max(11)
    .transform((items) => [...new Set(items)]),
  credit: z.boolean().default(false),
});

/** El término del equipo, si el grupo es de un macroevento, el término sigue abierto y las áreas son suyas. */
async function requireOpenTeam(tx: Tx, groupId: string, areas: string[]): Promise<string> {
  const [group] = await tx.select().from(workGroup).where(eq(workGroup.id, groupId));
  if (!group?.eventId || !isMacroeventGroup(group.kind)) {
    throw new DomainError(t("T-2353"));
  }
  const term = await getTerm(group.termId);
  if (!term || term.permanenceClosedAt) throw new DomainError(t("T-834"));
  const event = await getEventRef(group.eventId, tx);
  if (!event || !isMacroeventSlug(event.slug)) throw new DomainError(t("T-2384"));
  const known = macroeventAreas(event.slug);
  if (!areas.every((area) => known.some((item) => item.code === area))) {
    throw new DomainError(t("T-2384"));
  }
  return group.termId;
}

/** Una sola transacción registra áreas y, solo si se solicita, acredita desempeño. */
export async function saveMacroeventMemberAs(
  actor: Actor,
  groupId: string,
  raw: z.input<typeof teamMemberInputSchema>,
  editor: { isAdmin: boolean },
) {
  if (!editor.isAdmin || !actor.personId) throw new DomainError(t("T-768"));
  const input = teamMemberInputSchema.parse(raw);
  const joinContext = await loadAddMembersContext([input.personId]);
  const evaluationContext = input.credit
    ? await loadEvaluationContext(actor, groupId, editor)
    : null;
  return runCommand(actor, async (ctx) => {
    await shortAdvisoryLock(ctx.tx, `team-member:${groupId}:${input.personId}`);
    const termId = await requireOpenTeam(ctx.tx, groupId, input.areas);
    const match = and(
      eq(workGroupMembership.groupId, groupId),
      eq(workGroupMembership.personId, input.personId),
    );
    const [before] = await ctx.tx.select().from(workGroupMembership).where(match);
    // Entrar y volver van por el mismo camino que en las demás pantallas (ADR-116, ADR-119).
    if (!before || before.leftAt) {
      await addMembers(ctx, groupId, [input.personId], joinContext);
    }
    const saved = await requireRow(
      ctx.tx
        .update(workGroupMembership)
        .set({ areas: input.areas })
        .where(match)
        .returning({ id: workGroupMembership.id }),
    );
    await ctx.audit({
      action: "work-group.member-areas-set",
      entityType: "work_group_membership",
      entityId: saved.id,
      before: before
        ? { areas: before.areas, leftAt: before.leftAt, evaluation: before.evaluation }
        : null,
      after: { areas: input.areas, rejoined: !!before?.leftAt },
    });
    if (evaluationContext)
      await evaluate(
        ctx,
        { groupId, personId: input.personId, evaluation: "GOOD", note: "" },
        evaluationContext,
      );
    await requestRecompute(ctx, termId, input.personId);
  });
}

interface TeamParticipation {
  groupId: string;
  label: string;
  evaluation: Evaluation;
}

/** Lectura en lote; el llamador ya filtró consentimiento y acceso a las personas. */
export async function listTeamParticipations(
  personIds: string[],
  termId: string,
): Promise<Map<string, TeamParticipation[]>> {
  if (!personIds.length) return new Map();
  const [rows, events] = await Promise.all([
    getDb()
      .select({
        personId: workGroupMembership.personId,
        groupId: workGroup.id,
        name: workGroup.name,
        kind: workGroup.kind,
        eventId: workGroup.eventId,
        areas: workGroupMembership.areas,
        evaluation: workGroupMembership.evaluation,
      })
      .from(workGroupMembership)
      .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
      .where(
        and(
          inArray(workGroupMembership.personId, personIds),
          eq(workGroup.termId, termId),
          isNull(workGroupMembership.leftAt),
          inArray(workGroup.kind, [...MACROEVENT_GROUP_KINDS, "GAP_OE"]),
        ),
      )
      .orderBy(asc(workGroup.name)),
    listMacroevents(),
  ]);
  const participations = rows.flatMap((row) => {
    const prefix = row.kind === "GT_MACROEVENT" ? "GT" : row.kind === "GAP_OE" ? "GAP OE" : "GAP";
    const eventName = events.find((event) => event.id === row.eventId)?.name ?? row.name;
    const labels = row.areas.length
      ? row.areas.map((area) => `${prefix} · ${teamAreaLabel(area)} · ${eventName}`)
      : [`${prefix} · ${eventName}`];
    return labels.map((label) => ({ ...row, label }));
  });
  return groupBy(
    participations,
    (row) => row.personId,
    ({ groupId, label, evaluation }) => ({ groupId, label, evaluation }),
  );
}
