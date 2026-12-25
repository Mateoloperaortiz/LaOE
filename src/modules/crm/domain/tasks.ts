import { and, asc, desc, eq, isNull, lt, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { containsText, filterBy } from "@/db/filters";
import { advisoryLock } from "@/db/locks";
import { type Page, type PageRequest, readPage, requireRow, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { getPeopleByIds } from "@/modules/people";
import { requireConfigIn } from "@/modules/system";
import { t } from "@/shared/copy";
import { addBusinessDays, bogotaInputToUtc } from "@/shared/lib/dates";
import { LOCAL_INPUT } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { task } from "../schema";
import { organizationNames } from "./organizations";
import { type PersonScope, scopedPersonId } from "./person-scope";

// Tareas (02-crm.md): sin responsable las ven todos los ADMIN. La aplicación inserta en `task` solo
// por dos entradas (ADR-115): `createTask`, a mano desde una ficha, y `openTaskForReason`, la que
// abre el sistema, una sola por motivo y sujeto mientras siga abierta.

export const TASK_KINDS = [
  "GENERAL",
  "DELETION_REQUEST",
  "REQUEST",
  "COMMITTEE_REMOVAL",
  "LEAVE_EXPIRED",
  "INVENTORY_INCIDENT",
] as const;

export const taskInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  kind: z.enum(TASK_KINDS).default("GENERAL"),
  assigneeId: z.string().trim().min(1).optional(),
  dueAt: z.string().regex(LOCAL_INPUT).optional(),
  personId: z.string().trim().min(1).optional(),
  organizationId: z.string().trim().min(1).optional(),
  cardId: z.string().trim().min(1).optional(),
});

export type TaskInput = z.infer<typeof taskInputSchema>;

export interface TaskRow {
  id: string;
  title: string;
  kind: string;
  status: "OPEN" | "DONE";
  assigneeId: string | null;
  assigneeName: string | null;
  dueAt: Date | null;
  personId: string | null;
  personName: string | null;
  organizationId: string | null;
  organizationName: string | null;
  cardId: string | null;
  createdAt: Date;
  completedAt: Date | null;
  inventoryIncidentId: string | null;
}

interface TaskListParams extends PageRequest {
  q: string;
  /** "mine" (del actor), "unassigned" o cualquier otra cosa (todas). */
  assignee?: string | undefined;
  actorId?: string | undefined;
  status?: string | undefined;
  personId?: string | undefined;
  organizationId?: string | undefined;
  /** Solo vencidas y abiertas (tablero del admin). */
  overdue?: boolean | undefined;
}

async function withNames(rows: Array<typeof task.$inferSelect>): Promise<TaskRow[]> {
  const people = await getPeopleByIds(rows.flatMap((row) => [row.assigneeId, row.personId]));
  const organizations = await organizationNames(uniqueIds(rows.map((row) => row.organizationId)));
  const name = (id: string | null) => (id ? (people.get(id)?.fullName.trim() ?? null) : null);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    assigneeId: row.assigneeId,
    assigneeName: name(row.assigneeId),
    dueAt: row.dueAt,
    personId: row.personId,
    personName: name(row.personId),
    organizationId: row.organizationId,
    organizationName: row.organizationId ? (organizations.get(row.organizationId) ?? null) : null,
    cardId: row.cardId,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    inventoryIncidentId: row.reasonKey?.startsWith(INCIDENT_KEY_PREFIX)
      ? row.reasonKey.slice(INCIDENT_KEY_PREFIX.length)
      : null,
  }));
}

function assignedTo({ assignee, actorId }: TaskListParams): SQL | undefined {
  if (assignee === "mine") {
    return actorId ? eq(task.assigneeId, actorId) : sql`false`;
  }
  return assignee === "unassigned" ? isNull(task.assigneeId) : undefined;
}

export async function listTasks(params: TaskListParams): Promise<Page<TaskRow>> {
  const where = and(
    containsText(params.q, task.title),
    filterBy(task.status, params.status),
    filterBy(task.personId, params.personId),
    filterBy(task.organizationId, params.organizationId),
    params.overdue ? and(eq(task.status, "OPEN"), lt(task.dueAt, new Date())) : undefined,
    assignedTo(params),
  );
  const db = getDb();
  const { rows, total } = await readPage(
    params,
    db
      .select()
      .from(task)
      .where(where)
      .orderBy(asc(task.status), sql`${task.dueAt} asc nulls last`, desc(task.createdAt)),
    db.$count(task, where),
  );
  return { rows: await withNames(rows), total };
}

export async function getTask(id: string): Promise<TaskRow | null> {
  const rows = await getDb().select().from(task).where(eq(task.id, id)).limit(1);
  return (await withNames(rows))[0] ?? null;
}

export async function createTask(ctx: CommandContext, input: TaskInput): Promise<{ id: string }> {
  const values = {
    title: input.title,
    kind: input.kind,
    assigneeId: input.assigneeId ?? null,
    dueAt: input.dueAt ? bogotaInputToUtc(input.dueAt) : null,
    personId: input.personId ?? null,
    organizationId: input.organizationId ?? null,
    cardId: input.cardId ?? null,
    createdById: ctx.actor.personId,
  };
  const row = await writtenRow(ctx.tx.insert(task).values(values).returning({ id: task.id }));
  await ctx.audit({ action: "task.created", entityType: "task", entityId: row.id, after: values });
  return row;
}

export function createTaskAs(actor: Actor, input: TaskInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createTask(ctx, input));
}

/**
 * Por qué abre el sistema una tarea, y sobre quién o qué: un conjunto cerrado. El motivo y su
 * sujeto son la identidad de la tarea mientras siga abierta; el título es solo lo que se lee.
 */
type TaskReason =
  | { type: "DELETION_REQUEST"; personId: string }
  | { type: "COMMITTEE_REMOVAL"; personId: string; committeeId: string }
  | { type: "TERM_SUCCESSOR_MISSING"; termCode: string }
  | { type: "LEAVE_EXPIRED"; personId: string }
  | { type: "REQUEST"; requestId: string; personId: string }
  | { type: "SPONSORSHIP_WON"; cardId: string; organizationId: string }
  | { type: "GROUP_ADMISSION_FAILED"; personId: string; callId: string }
  | { type: "INVENTORY_INCIDENT"; personId: string; incidentId: string };

/** Las claves de la configuración que traen un plazo en días hábiles: un conjunto cerrado. */
const DUE_CONFIG_KEYS = ["privacy.deletionDays", "requests.taskDays"] as const;

/** Un instante, o los días hábiles de una clave de la configuración contados desde ahora. */
type TaskDue = { at: Date } | { businessDays: (typeof DUE_CONFIG_KEYS)[number] };

/**
 * Lo que la entrada no reconoce (un motivo fuera del conjunto o sin sujeto, un título vacío, un
 * vencimiento que no es un instante ni una clave de plazo) lo rechaza con este error, antes de escribir.
 */
export class ReasonTaskInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReasonTaskInputError";
  }
}

function isInstant(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

interface ReasonTaskInput {
  reason: TaskReason;
  title: string;
  assigneeId: string | null;
  due: TaskDue | null;
  /** La persona que la pidió, si hubo una: queda como `createdById`. La auditoría lleva al actor. */
  requestedById: string | null;
  /** El instante desde el que se cuentan los días hábiles; por omisión, ahora. */
  now?: Date;
}

/** De esta clave se saca también la novedad que enlaza la lista de tareas. */
const INCIDENT_KEY_PREFIX = "INVENTORY_INCIDENT:incident:";

interface ReasonSpec {
  /** La clave que se guarda en `task.reasonKey`: el motivo y su sujeto. */
  key: string;
  kind: (typeof TASK_KINDS)[number];
  personId: string | null;
  organizationId: string | null;
  cardId: string | null;
  /**
   * Cómo se reconoce la tarea abierta del mismo motivo entre las que no tienen clave, que son
   * anteriores a ella: así no se abre otra.
   */
  legacy: SQL | undefined;
}

/** Un id vacío no identifica nada: falla cerrado, antes de tocar la base. */
function requireId(type: TaskReason["type"], value: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ReasonTaskInputError(`Al motivo ${type} le falta su sujeto`);
  }
  return value;
}

function reasonSpec(reason: TaskReason, title: string): ReasonSpec {
  if (typeof reason !== "object" || reason === null) {
    throw new ReasonTaskInputError("A la tarea le falta su motivo");
  }
  const none = { personId: null, organizationId: null, cardId: null, legacy: undefined };
  switch (reason.type) {
    case "DELETION_REQUEST": {
      const personId = requireId(reason.type, reason.personId);
      return {
        ...none,
        key: `${reason.type}:person:${personId}`,
        kind: "DELETION_REQUEST",
        personId,
        legacy: and(eq(task.personId, personId), eq(task.kind, "DELETION_REQUEST")),
      };
    }
    case "COMMITTEE_REMOVAL": {
      const personId = requireId(reason.type, reason.personId);
      const committeeId = requireId(reason.type, reason.committeeId);
      return {
        ...none,
        key: `${reason.type}:person:${personId}:committee:${committeeId}`,
        kind: "COMMITTEE_REMOVAL",
        personId,
        legacy: and(
          eq(task.personId, personId),
          eq(task.kind, "COMMITTEE_REMOVAL"),
          eq(task.title, title),
        ),
      };
    }
    case "TERM_SUCCESSOR_MISSING":
      return {
        ...none,
        key: `${reason.type}:term:${requireId(reason.type, reason.termCode)}`,
        kind: "GENERAL",
        legacy: eq(task.title, title),
      };
    case "LEAVE_EXPIRED": {
      const personId = requireId(reason.type, reason.personId);
      return {
        ...none,
        key: `${reason.type}:person:${personId}`,
        kind: "LEAVE_EXPIRED",
        personId,
        legacy: and(eq(task.personId, personId), eq(task.kind, "LEAVE_EXPIRED")),
      };
    }
    // La solicitud y la tarjeta no buscaban una tarea abierta: no tienen regla vieja.
    case "REQUEST":
      return {
        ...none,
        key: `${reason.type}:request:${requireId(reason.type, reason.requestId)}`,
        kind: "REQUEST",
        personId: requireId(reason.type, reason.personId),
      };
    case "SPONSORSHIP_WON":
      return {
        ...none,
        key: `${reason.type}:card:${requireId(reason.type, reason.cardId)}`,
        kind: "GENERAL",
        organizationId: requireId(reason.type, reason.organizationId),
        cardId: reason.cardId,
      };
    case "INVENTORY_INCIDENT":
      return {
        ...none,
        key: `${INCIDENT_KEY_PREFIX}${requireId(reason.type, reason.incidentId)}`,
        kind: "INVENTORY_INCIDENT",
        personId: requireId(reason.type, reason.personId),
      };
    // Una inscripción aceptada que no entró a su grupo (ADR-116): una por persona y convocatoria.
    case "GROUP_ADMISSION_FAILED": {
      const personId = requireId(reason.type, reason.personId);
      return {
        ...none,
        key: `${reason.type}:person:${personId}:call:${requireId(reason.type, reason.callId)}`,
        kind: "GENERAL",
        personId,
      };
    }
    default:
      // Falla cerrado: un motivo que no está en el conjunto no abre nada.
      throw new ReasonTaskInputError(
        `Motivo de tarea desconocido: ${String((reason as { type?: unknown }).type)}`,
      );
  }
}

/**
 * El vencimiento como instante. El plazo en días hábiles se lee por la conexión del comando, no del
 * pool: con la transacción abierta, una lectura por otra conexión deja a una ráfaga esperándose a sí misma.
 */
async function dueInstant(
  ctx: CommandContext,
  due: TaskDue | null,
  now: Date,
): Promise<Date | null> {
  if (due === null) {
    return null;
  }
  if (typeof due !== "object") {
    throw new ReasonTaskInputError("El vencimiento de la tarea no se reconoce");
  }
  if ("at" in due) {
    if (!isInstant(due.at)) {
      throw new ReasonTaskInputError("El vencimiento de la tarea no es un instante");
    }
    return due.at;
  }
  if (!DUE_CONFIG_KEYS.includes(due.businessDays)) {
    throw new ReasonTaskInputError("El vencimiento de la tarea no se reconoce");
  }
  if (!isInstant(now)) {
    throw new ReasonTaskInputError("El instante desde el que se cuenta el plazo no es un instante");
  }
  return addBusinessDays(now, await requireConfigIn(ctx, due.businessDays));
}

/**
 * Abre la tarea de un motivo, o devuelve la que ya está abierta por ese motivo y ese sujeto. Busca
 * y escribe bajo un candado consultivo por clave: dos aperturas a la vez dejan una sola.
 */
export async function openTaskForReason(
  ctx: CommandContext,
  input: ReasonTaskInput,
): Promise<{ id: string; created: boolean }> {
  const spec = reasonSpec(input.reason, input.title);
  if (typeof input.title !== "string" || input.title.trim() === "") {
    throw new ReasonTaskInputError("A la tarea le falta su título");
  }
  const dueAt = await dueInstant(ctx, input.due, input.now ?? new Date());
  await advisoryLock(ctx.tx, `task:${spec.key}`);
  // Una novedad de inventario tiene una sola tarea, aunque ya esté completada.
  const findExisting = (where: SQL | undefined) =>
    ctx.tx
      .select({ id: task.id })
      .from(task)
      .where(
        and(
          input.reason.type === "INVENTORY_INCIDENT" ? undefined : eq(task.status, "OPEN"),
          where,
        ),
      )
      .orderBy(asc(task.createdAt), asc(task.id))
      .limit(1);
  let [existing] = await findExisting(eq(task.reasonKey, spec.key));
  if (!existing && spec.legacy) {
    [existing] = await findExisting(and(isNull(task.reasonKey), spec.legacy));
  }
  if (existing) {
    return { id: existing.id, created: false };
  }
  // El título no va a la auditoría: nombra a la persona, y la auditoría de una tarea se queda
  // cuando la anonimización borra la fila (ADR-030).
  const facts = {
    kind: spec.kind,
    assigneeId: input.assigneeId,
    dueAt,
    personId: spec.personId,
    organizationId: spec.organizationId,
    cardId: spec.cardId,
    reasonKey: spec.key,
    createdById: input.requestedById,
  };
  const row = await writtenRow(
    ctx.tx
      .insert(task)
      .values({ title: input.title, ...facts })
      .returning({ id: task.id }),
  );
  await ctx.audit({ action: "task.created", entityType: "task", entityId: row.id, after: facts });
  return { id: row.id, created: true };
}

/** La tarea de un motivo en su propia transacción: así la abren los handlers, a nombre del sistema. */
export function openTaskForReasonAs(
  actor: Actor,
  input: ReasonTaskInput,
): Promise<{ id: string; created: boolean }> {
  return runCommand(actor, (ctx) => openTaskForReason(ctx, input));
}

export async function completeTask(ctx: CommandContext, id: string): Promise<void> {
  const row = await requireRow(ctx.tx.select().from(task).where(eq(task.id, id)));
  if (row.status === "DONE") {
    return;
  }
  await ctx.tx
    .update(task)
    .set({ status: "DONE", completedAt: new Date(), completedById: ctx.actor.personId })
    .where(eq(task.id, id));
  await ctx.audit({
    action: "task.completed",
    entityType: "task",
    entityId: id,
    before: { status: row.status },
    after: { status: "DONE" },
  });
}

/**
 * Completa una tarea desde la ficha de su persona, que es obligatoria (ADR-122): la tarea sobre
 * otra persona responde como una que no existe.
 */
export function completePersonTaskAs(actor: Actor, id: string, scope: PersonScope): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const personId = scopedPersonId(scope);
    const [row] = await ctx.tx
      .select({ personId: task.personId })
      .from(task)
      .where(eq(task.id, id));
    if (!row || personId === null || row.personId !== personId) {
      throw new DomainError(t("T-032"));
    }
    await completeTask(ctx, id);
  });
}

export async function countOpenTasksFor(personId: string): Promise<number> {
  return getDb().$count(task, and(eq(task.personId, personId), eq(task.status, "OPEN")));
}

/** Salida o anonimización: las tareas sobre la persona no son historia y se borran. */
export async function deleteTasksFor(exec: Executor, personId: string): Promise<number> {
  const deleted = await exec
    .delete(task)
    .where(eq(task.personId, personId))
    .returning({ id: task.id });
  return deleted.length;
}
