import { and, count, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { duplicateError, isUniqueViolation } from "@/db/errors";
import { advisoryLock } from "@/db/locks";
import { requireRow, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { workGroupMembershipChanged } from "@/domain-events/permanence";
import { getEventRef, getMacroeventEdition } from "@/modules/events";
import { listMembershipStatuses, lockMembershipCycles } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import { recordIdSchema } from "@/shared/lib/record-id";
import { workGroup, workGroupEvaluator, workGroupMembership } from "../schema";
import { getGroup, type WorkGroupRow } from "./group-reads";
import { GROUP_CODE, isMacroeventGroup, WORK_GROUP_KINDS } from "./params";
import { requestRecompute } from "./recompute";

const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;
const optionalId = z.preprocess(blankToUndefined, z.string().min(1).optional());

export const groupInputSchema = z.object({
  termId: z.string().min(1),
  kind: z.enum(WORK_GROUP_KINDS),
  name: z.string().trim().min(2).max(120),
  code: z.preprocess(
    blankToUndefined,
    z.string().trim().toUpperCase().regex(GROUP_CODE).optional(),
  ),
  editionId: optionalId,
  eventId: optionalId,
  leaderPersonId: optionalId,
});
export type GroupInput = z.infer<typeof groupInputSchema>;

function toValues(input: GroupInput) {
  return {
    termId: input.termId,
    kind: input.kind,
    name: input.name,
    code: input.code ?? null,
    editionId: input.editionId ?? null,
    eventId: input.eventId ?? null,
    leaderPersonId: input.leaderPersonId ?? null,
  };
}

/** El rechazo que se le muestra a GH si el grupo choca con otro; si no choca, el mismo error. */
function groupConflict(error: unknown): unknown {
  if (
    isUniqueViolation(error, "work_group_macroevent_term_unique") ||
    isUniqueViolation(error, "work_group_gap_macroevent_term_unique")
  ) {
    return new DomainError(t("T-2352"));
  }
  return duplicateError(error, "work_group_code_unique", t("T-758"), "code");
}

/** Resuelve la identidad del macroevento incluso si el formulario solo recibió su edición. */
async function resolveGroupEvent(
  ctx: CommandContext,
  input: { kind: string; eventId?: string | undefined; editionId?: string | undefined },
): Promise<string | undefined> {
  if (!isMacroeventGroup(input.kind)) return input.eventId;
  const edition = input.editionId ? await getMacroeventEdition(input.editionId, ctx.tx) : null;
  if (input.editionId && !edition) throw new DomainError(t("T-2353"));
  if (edition && input.eventId && input.eventId !== edition.eventId)
    throw new DomainError(t("T-2353"));
  const eventId = edition?.eventId ?? input.eventId;
  if (eventId && !(await getEventRef(eventId, ctx.tx))) throw new DomainError(t("T-2353"));
  return eventId;
}

export async function createGroup(ctx: CommandContext, input: GroupInput): Promise<{ id: string }> {
  const values = toValues({ ...input, eventId: await resolveGroupEvent(ctx, input) });
  try {
    const row = await writtenRow(
      ctx.tx
        .insert(workGroup)
        .values({ ...values, createdById: ctx.actor.personId })
        .returning({ id: workGroup.id }),
    );
    await ctx.audit({
      action: "work-group.created",
      entityType: "work_group",
      entityId: row.id,
      after: values,
    });
    return row;
  } catch (error) {
    throw groupConflict(error);
  }
}

export async function updateGroup(
  ctx: CommandContext,
  id: string,
  input: GroupInput,
): Promise<void> {
  const before = await requireRow(ctx.tx.select().from(workGroup).where(eq(workGroup.id, id)));
  // Sin macroevento ni edición que lo diga, el grupo conserva el que tenía.
  const keptEventId = input.editionId ? undefined : (before.eventId ?? undefined);
  const eventId = await resolveGroupEvent(ctx, {
    ...input,
    eventId: input.eventId ?? keptEventId,
  });
  const values = toValues({ ...input, eventId });
  try {
    await ctx.tx
      .update(workGroup)
      .set({ ...values, termId: before.termId })
      .where(eq(workGroup.id, id));
  } catch (error) {
    throw groupConflict(error);
  }
  await ctx.audit({
    action: "work-group.updated",
    entityType: "work_group",
    entityId: id,
    before: { name: before.name, code: before.code, leaderPersonId: before.leaderPersonId },
    after: values,
  });
}

export const evaluatorIdsSchema = z
  .array(recordIdSchema)
  .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") });

/** Reemplaza el conjunto de evaluadores del grupo. */
export async function setEvaluators(
  ctx: CommandContext,
  groupId: string,
  personIds: string[],
): Promise<void> {
  const parsed = evaluatorIdsSchema.safeParse(personIds);
  if (!parsed.success) throw new DomainError(t("T-260"));
  const wanted = [...new Set(parsed.data)];
  await ctx.tx.delete(workGroupEvaluator).where(eq(workGroupEvaluator.groupId, groupId));
  if (wanted.length > 0) {
    await ctx.tx
      .insert(workGroupEvaluator)
      .values(wanted.map((personId) => ({ groupId, personId })));
  }
  await ctx.audit({
    action: "work-group.evaluators-set",
    entityType: "work_group",
    entityId: groupId,
    after: { personIds: wanted },
  });
}

/** Tope de comités de trabajo por persona y término (Est. art. 4 par. 3). */
const MAX_WORK_COMMITTEES = 2;

interface AddMembersContext {
  /** Estado de membresía de cada persona, leído en el wrapper: solo entran activos (T-752). */
  statuses: Map<string, { name: string; status: string }>;
}

/**
 * Por qué una persona no puede entrar al grupo, o `null` si puede. Es la misma comprobación para
 * quien agrega y para quien pregunta antes de aceptar una inscripción (ADR-116).
 */
async function joinBlocker(
  exec: Executor,
  group: WorkGroupRow,
  personId: string,
  person: { name: string; status: string } | undefined,
): Promise<string | null> {
  if (!person || person.status !== "ACTIVE") {
    return t("T-752", { nombre: person?.name ?? personId });
  }
  if (group.kind === "WORK_COMMITTEE") {
    const [others] = await exec
      .select({ n: count() })
      .from(workGroupMembership)
      .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
      .where(
        and(
          eq(workGroupMembership.personId, personId),
          isNull(workGroupMembership.leftAt),
          eq(workGroup.termId, group.termId),
          eq(workGroup.kind, "WORK_COMMITTEE"),
          ne(workGroup.id, group.id),
        ),
      );
    if ((others?.n ?? 0) >= MAX_WORK_COMMITTEES) {
      return t("T-2284", { nombre: person.name });
    }
  }
  return null;
}

/**
 * Lo que responde permanence cuando crm pregunta, antes de aceptar una inscripción, si el grupo
 * admite a la persona (ADR-037). Quien de verdad decide es `addMembers`.
 */
export async function groupJoinBlocker(groupId: string, personId: string): Promise<string | null> {
  const group = await getGroup(groupId);
  if (!group) {
    return t("T-032");
  }
  const { statuses } = await loadAddMembersContext([personId]);
  return joinBlocker(getDb(), group, personId, statuses.get(personId));
}

interface AddMembersResult {
  /** Cuántas personas entraron: las nuevas y las que volvieron. */
  added: number;
  /** Quienes volvieron después de haber salido: su evaluación quedó pendiente otra vez. */
  returned: string[];
  /** Quienes ya estaban en el grupo: no cambió nada. */
  already: string[];
}

/** Avisa que la persona entró o salió del grupo y encola su recálculo. */
async function membershipChanged(
  ctx: CommandContext,
  group: WorkGroupRow,
  personId: string,
  change: "JOINED" | "LEFT",
): Promise<void> {
  await ctx.emit(
    eventOf(workGroupMembershipChanged, {
      actorId: ctx.actor.personId,
      personId,
      termId: group.termId,
      groupId: group.id,
      groupName: group.name,
      kind: group.kind,
      change,
    }),
  );
  await requestRecompute(ctx, group.termId, personId);
}

/**
 * Devuelve al grupo a quien había salido, con una evaluación nueva pendiente. La fila se toma porque
 * una segunda alta a la vez tiene que esperar acá y encontrarla viva. `false` si ya estaba.
 */
async function returnMember(
  ctx: CommandContext,
  groupId: string,
  personId: string,
): Promise<boolean> {
  const [existing] = await ctx.tx
    .select()
    .from(workGroupMembership)
    .where(
      and(eq(workGroupMembership.groupId, groupId), eq(workGroupMembership.personId, personId)),
    )
    .for("update");
  if (!existing || existing.leftAt === null) {
    return false;
  }
  await ctx.tx
    .update(workGroupMembership)
    .set({
      leftAt: null,
      evaluation: "PENDING",
      evaluatedAt: null,
      evaluatedById: null,
      note: null,
    })
    .where(eq(workGroupMembership.id, existing.id));
  const { leftAt, evaluation, evaluatedById, evaluatedAt, note } = existing;
  await ctx.audit({
    action: "work-group.member-returned",
    entityType: "work_group_membership",
    entityId: existing.id,
    before: { leftAt, evaluation, evaluatedById, evaluatedAt, note },
    after: { groupId, personId, evaluation: "PENDING" },
  });
  return true;
}

/**
 * Agrega personas al grupo. Es idempotente: quien ya está, se queda, y quien había salido vuelve a su
 * misma pertenencia, con la fecha de ingreso que tenía; su evaluación anterior queda en la auditoría.
 */
export async function addMembers(
  ctx: CommandContext,
  groupId: string,
  personIds: string[],
  context: AddMembersContext,
): Promise<AddMembersResult> {
  const group = await requireRow(ctx.tx.select().from(workGroup).where(eq(workGroup.id, groupId)));
  const result: AddMembersResult = { added: 0, returned: [], already: [] };
  // En orden de id: dos altas con las mismas personas toman sus candados en el mismo orden.
  for (const personId of [...new Set(personIds)].sort()) {
    // Contar y escribir bajo el mismo candado: dos altas a la vez de la misma persona se esperan.
    if (group.kind === "WORK_COMMITTEE") {
      await advisoryLock(ctx.tx, `work-committees:${group.termId}:${personId}`);
    }
    const blocker = await joinBlocker(ctx.tx, group, personId, context.statuses.get(personId));
    if (blocker) {
      throw new DomainError(blocker);
    }
    const [row] = await ctx.tx
      .insert(workGroupMembership)
      .values({ groupId, personId })
      .onConflictDoNothing()
      .returning({ id: workGroupMembership.id });
    if (row) {
      await ctx.audit({
        action: "work-group.member-added",
        entityType: "work_group_membership",
        entityId: row.id,
        after: { groupId, personId },
      });
    } else if (await returnMember(ctx, groupId, personId)) {
      result.returned.push(personId);
    } else {
      result.already.push(personId);
      continue;
    }
    result.added += 1;
    await membershipChanged(ctx, group, personId, "JOINED");
  }
  return result;
}

export async function removeMember(
  ctx: CommandContext,
  groupId: string,
  personId: string,
  now = new Date(),
): Promise<boolean> {
  // Retirar del CML y confirmar movimientos comparten la barrera del operador. Se toma antes de filas.
  await lockMembershipCycles(ctx.tx, [personId, ctx.actor.personId]);
  const group = await requireRow(ctx.tx.select().from(workGroup).where(eq(workGroup.id, groupId)));
  const [row] = await ctx.tx
    .update(workGroupMembership)
    .set({ leftAt: now })
    .where(
      and(
        eq(workGroupMembership.groupId, groupId),
        eq(workGroupMembership.personId, personId),
        isNull(workGroupMembership.leftAt),
      ),
    )
    .returning({ id: workGroupMembership.id });
  if (!row) {
    return false;
  }
  await ctx.audit({
    action: "work-group.member-removed",
    entityType: "work_group_membership",
    entityId: row.id,
    after: { groupId, personId },
  });
  await membershipChanged(ctx, group, personId, "LEFT");
  return true;
}

export function createGroupAs(actor: Actor, input: GroupInput) {
  return runCommand(actor, (ctx) => createGroup(ctx, input));
}

export function updateGroupAs(actor: Actor, id: string, input: GroupInput) {
  return runCommand(actor, (ctx) => updateGroup(ctx, id, input));
}

export function setEvaluatorsAs(actor: Actor, groupId: string, personIds: string[]) {
  return runCommand(actor, (ctx) => setEvaluators(ctx, groupId, personIds));
}

export async function loadAddMembersContext(personIds: string[]): Promise<AddMembersContext> {
  const refs = await listMembershipStatuses(personIds);
  return {
    statuses: new Map(
      [...refs].map(([id, ref]) => [id, { name: ref.fullName, status: ref.status }]),
    ),
  };
}

export async function addMembersAs(actor: Actor, groupId: string, personIds: string[]) {
  const context = await loadAddMembersContext(personIds);
  return runCommand(actor, (ctx) => addMembers(ctx, groupId, personIds, context));
}

export function removeMemberAs(actor: Actor, groupId: string, personId: string) {
  return runCommand(actor, (ctx) => removeMember(ctx, groupId, personId));
}
