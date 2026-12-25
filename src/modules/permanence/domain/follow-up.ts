import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireFound, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import { currentSeatAuthority } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  capCompanion,
  followUpEntry,
  followUpTemplate,
  workGroup,
  workGroupMembership,
} from "../schema";
import { FOLLOW_UP_KINDS, type FollowUpKind } from "./follow-up-pure";
import { isCapMember, isWorkCommittee } from "./work-committees";

// La bitácora de la Presidencia (ADR-197). En el CAP, cada comité del semestre tiene un
// acompañante, que guarda el plan del mes y una nota por reunión; las leen la Presidencia y el CAP.
// Las preguntas salen de plantillas que la Presidencia edita sin código; sin plantilla guardada,
// valen las del catálogo de textos. Cada entrada guarda las preguntas como estaban al escribirla.

export type FollowUpEntryRow = typeof followUpEntry.$inferSelect;

/** Las preguntas de fábrica de cada formato, del catálogo de textos (hoja de la Presidencia 2027). */
const DEFAULT_QUESTIONS: Record<FollowUpKind, Parameters<typeof tList>[0]> = {
  CAP_PLAN: "T-5124",
  CAP_MEETING: "T-5125",
  EDITION_PLAN: "T-5126",
  EDITION_MEETING: "T-5127",
  EDITION_HANDOVER: "T-5128",
};

const guard = (index: number) => tList("T-5129")[index] ?? "";

/** Las preguntas vigentes de un formato; con `roleCode`, las generales más las propias del cargo. */
export async function templateQuestions(
  kind: FollowUpKind,
  roleCode: string | null = null,
  exec: Executor = getDb(),
): Promise<string[]> {
  const rows = await exec
    .select()
    .from(followUpTemplate)
    .where(
      and(
        eq(followUpTemplate.kind, kind),
        roleCode ? undefined : isNull(followUpTemplate.roleCode),
      ),
    );
  const general =
    rows.find((row) => row.roleCode === null)?.questions ?? tList(DEFAULT_QUESTIONS[kind]);
  const own = roleCode ? (rows.find((row) => row.roleCode === roleCode)?.questions ?? []) : [];
  return [...general, ...own];
}

/** Solo las preguntas propias de un cargo de la mesa, para editarlas aparte de las generales. */
export async function roleQuestions(kind: FollowUpKind, roleCode: string): Promise<string[]> {
  const [row] = await getDb()
    .select()
    .from(followUpTemplate)
    .where(and(eq(followUpTemplate.kind, kind), eq(followUpTemplate.roleCode, roleCode)));
  return row?.questions ?? [];
}

/** Solo quien ocupa hoy la Presidencia. */
export async function assertPresidency(ctx: CommandContext): Promise<void> {
  if (!(await isPresidency(ctx))) throw new DomainError(guard(0));
}

async function isPresidency(ctx: CommandContext): Promise<boolean> {
  return (
    ctx.actor.personId !== null &&
    (await currentSeatAuthority(ctx.actor.personId, "PRESIDENT", ctx.tx)) === "HOLDER"
  );
}

export async function currentTermId(): Promise<string> {
  const term = requireFound(await getCurrentTerm());
  return term.id;
}

// --- Plantillas ---

const templateInputSchema = z.object({
  kind: z.enum(FOLLOW_UP_KINDS),
  roleCode: z.string().trim().min(1).max(60).nullable().default(null),
  questions: z.array(z.string().trim().min(2).max(300)).max(30),
});

type TemplateInput = z.input<typeof templateInputSchema>;

/** La Presidencia cambia las preguntas de un formato. */
async function saveTemplate(ctx: CommandContext, raw: TemplateInput): Promise<void> {
  const input = templateInputSchema.parse(raw);
  await assertPresidency(ctx);
  // La plantilla general necesita al menos una pregunta; la de un cargo puede quedar vacía.
  if (input.questions.length === 0 && !input.roleCode) throw new DomainError(guard(4));
  const [before] = await ctx.tx
    .select()
    .from(followUpTemplate)
    .where(
      and(
        eq(followUpTemplate.kind, input.kind),
        input.roleCode
          ? eq(followUpTemplate.roleCode, input.roleCode)
          : isNull(followUpTemplate.roleCode),
      ),
    );
  if (before) {
    await ctx.tx
      .update(followUpTemplate)
      .set({ questions: input.questions, updatedById: ctx.actor.personId })
      .where(eq(followUpTemplate.id, before.id));
  } else {
    await ctx.tx.insert(followUpTemplate).values({ ...input, updatedById: ctx.actor.personId });
  }
  await ctx.audit({
    action: "follow-up.template-saved",
    entityType: "follow_up_template",
    entityId: before?.id ?? input.kind,
    before: before ? { questions: before.questions } : undefined,
    after: { kind: input.kind, roleCode: input.roleCode, questions: input.questions },
  });
}

// --- Acompañantes del CAP ---

async function companionOf({ tx }: CommandContext, termId: string, committeeId: string) {
  const [row] = await tx
    .select()
    .from(capCompanion)
    .where(and(eq(capCompanion.termId, termId), eq(capCompanion.committeeId, committeeId)));
  return row;
}

/** La Presidencia asigna o quita el acompañante de un comité en el semestre. */
async function assignCompanion(
  ctx: CommandContext,
  committeeId: string,
  personId: string | null,
): Promise<void> {
  await assertPresidency(ctx);
  const termId = await currentTermId();
  if (personId && !(await isCapMember(personId, termId, ctx.tx))) {
    throw new DomainError(guard(1), "personId");
  }
  const before = await companionOf(ctx, termId, committeeId);
  if (before) await ctx.tx.delete(capCompanion).where(eq(capCompanion.id, before.id));
  if (personId) {
    await ctx.tx
      .insert(capCompanion)
      .values({ termId, committeeId, personId, assignedById: ctx.actor.personId });
  }
  await ctx.audit({
    action: "follow-up.companion-assigned",
    entityType: "committee",
    entityId: committeeId,
    before: { personId: before?.personId ?? null },
    after: { personId },
  });
}

/** Quienes están en el CAP del semestre, para elegir acompañante. */
export async function listCapMembers(termId: string): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ personId: workGroupMembership.personId })
    .from(workGroupMembership)
    .innerJoin(workGroup, eq(workGroup.id, workGroupMembership.groupId))
    .where(and(isWorkCommittee(termId, "CAP"), isNull(workGroupMembership.leftAt)));
  return rows.map((row) => row.personId);
}

export async function listCompanions(termId: string): Promise<Map<string, string>> {
  const rows = await getDb().select().from(capCompanion).where(eq(capCompanion.termId, termId));
  return new Map(rows.map((row) => [row.committeeId, row.personId]));
}

// --- La bitácora del comité ---

const answersSchema = z.array(z.string().trim().max(4000)).max(30);

/** El mes del plan o el día de la reunión. */
export const entryDateFields = {
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  occurredOn: z.iso.date().optional(),
};

const capEntryInputSchema = z.object({
  committeeId: z.string().trim().min(1),
  kind: z.enum(["CAP_PLAN", "CAP_MEETING"]),
  ...entryDateFields,
  answers: answersSchema,
});

type CapEntryInput = z.input<typeof capEntryInputSchema>;

/** Escribe en la bitácora del comité su acompañante o la Presidencia. */
async function assertWritesFor(ctx: CommandContext, committeeId: string, termId: string) {
  if (await isPresidency(ctx)) return;
  const companion = await companionOf(ctx, termId, committeeId);
  if (!companion || companion.personId !== ctx.actor.personId) {
    throw new DomainError(guard(2));
  }
}

/** Las preguntas con sus respuestas; al menos una tiene que decir algo. */
export function answersTo(questions: string[], answers: string[]) {
  if (!answers.some((answer) => answer.trim().length > 0)) throw new DomainError(guard(3));
  return questions.map((question, index) => ({ question, answer: (answers[index] ?? "").trim() }));
}

type FollowUpEntryValues = typeof followUpEntry.$inferInsert;

export async function insertEntry(
  ctx: CommandContext,
  values: FollowUpEntryValues,
): Promise<{ id: string }> {
  const row = await writtenRow(
    ctx.tx
      .insert(followUpEntry)
      .values({ ...values, authorId: ctx.actor.personId })
      .returning({ id: followUpEntry.id }),
  );
  await ctx.audit({
    action: "follow-up.entry-created",
    entityType: "follow_up_entry",
    entityId: row.id,
    after: values,
  });
  return row;
}

/** Cambia las respuestas de una entrada que ya existe. */
export async function reviseEntry(
  ctx: CommandContext,
  before: FollowUpEntryRow,
  changes: Pick<FollowUpEntryValues, "answers"> & { occurredOn?: string },
  action: string,
): Promise<{ id: string }> {
  await ctx.tx
    .update(followUpEntry)
    .set({ ...changes, authorId: ctx.actor.personId })
    .where(eq(followUpEntry.id, before.id));
  await ctx.audit({
    action,
    entityType: "follow_up_entry",
    entityId: before.id,
    before: { answers: before.answers },
    after: { answers: changes.answers },
  });
  return { id: before.id };
}

/** De quién es una bitácora. */
type LogSubject = { committeeId: string } | { editionId: string };

function entriesOf(subject: LogSubject) {
  return "committeeId" in subject
    ? eq(followUpEntry.committeeId, subject.committeeId)
    : eq(followUpEntry.editionId, subject.editionId);
}

type LogEntryValues = Pick<FollowUpEntryValues, "termId" | "answers"> & {
  kind: Exclude<FollowUpKind, "EDITION_HANDOVER">;
} & LogSubject;

/** El plan del mes, uno por mes: guardarlo otra vez lo reemplaza. */
async function savePlan(
  ctx: CommandContext,
  values: LogEntryValues,
  month: string,
): Promise<{ id: string }> {
  const [before] = await ctx.tx
    .select()
    .from(followUpEntry)
    .where(
      and(eq(followUpEntry.kind, values.kind), entriesOf(values), eq(followUpEntry.month, month)),
    );
  return before
    ? reviseEntry(ctx, before, { answers: values.answers }, "follow-up.entry-updated")
    : insertEntry(ctx, { ...values, month, occurredOn: `${month}-01` });
}

/** El plan del mes o una nota de reunión; sin fecha, los de hoy. */
export function saveLogEntry(
  ctx: CommandContext,
  values: LogEntryValues,
  { month, occurredOn }: { month?: string | undefined; occurredOn?: string | undefined },
  now: Date,
): Promise<{ id: string }> {
  const today = todayKey(now);
  return values.kind === "CAP_PLAN" || values.kind === "EDITION_PLAN"
    ? savePlan(ctx, values, month ?? today.slice(0, 7))
    : insertEntry(ctx, { ...values, occurredOn: occurredOn ?? today });
}

/** Los planes y las reuniones, de lo más nuevo a lo más viejo. */
export function listLog(
  subject: LogSubject,
  kinds: Array<LogEntryValues["kind"]>,
): Promise<FollowUpEntryRow[]> {
  return getDb()
    .select()
    .from(followUpEntry)
    .where(and(entriesOf(subject), inArray(followUpEntry.kind, kinds)))
    .orderBy(desc(followUpEntry.occurredOn), desc(followUpEntry.createdAt));
}

/** El plan del mes del comité o una nota de reunión. */
async function saveCapEntry(
  ctx: CommandContext,
  raw: CapEntryInput,
  now = new Date(),
): Promise<{ id: string }> {
  const { kind, committeeId, ...input } = capEntryInputSchema.parse(raw);
  const termId = await currentTermId();
  await assertWritesFor(ctx, committeeId, termId);
  const answers = answersTo(await templateQuestions(kind, null, ctx.tx), input.answers);
  return saveLogEntry(ctx, { kind, termId, committeeId, answers }, input, now);
}

export async function listCommitteeLog(committeeId: string): Promise<FollowUpEntryRow[]> {
  return listLog({ committeeId }, ["CAP_PLAN", "CAP_MEETING"]);
}

// Comandos (ADR-003).

export function saveTemplateAs(actor: Actor, input: TemplateInput): Promise<void> {
  return runCommand(actor, (ctx) => saveTemplate(ctx, input));
}

export function assignCompanionAs(
  actor: Actor,
  committeeId: string,
  personId: string | null,
): Promise<void> {
  return runCommand(actor, (ctx) => assignCompanion(ctx, committeeId, personId));
}

export function saveCapEntryAs(actor: Actor, input: CapEntryInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => saveCapEntry(ctx, input));
}
