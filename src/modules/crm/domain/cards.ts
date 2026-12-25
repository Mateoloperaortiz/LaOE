import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireFound, requireRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { cardCreated, cardMoved } from "@/domain-events/crm";
import { eventOf } from "@/domain-events/define";
import { getEdition, listEditionOptions } from "@/modules/events";
import {
  type AdmitInput,
  admitPerson,
  getMembershipRef,
  getPeopleByIds,
  getPersonRecord,
  markApplicant,
} from "@/modules/people";
import { t } from "@/shared/copy";
import { bogotaDateTime } from "@/shared/lib/date-input";
import { DomainError } from "@/shared/lib/errors";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { card, pipeline, pipelineStage } from "../schema";
import { addNote, addOrganizationNote } from "./interactions";
import { organizationNames } from "./organizations";
import { assertInPipeline, type PipelineScope } from "./pipeline-scope";
import { listStages } from "./pipelines";
import { closedAtForStage, type PipelineKind } from "./pipelines-pure";
import { createTask, openTaskForReason, taskInputSchema } from "./tasks";

// Tarjetas (02-crm.md, ADR-037): una persona o una organización avanzando por un pipeline.

type CardRecord = typeof card.$inferSelect;

export const cardInputSchema = z
  .object({
    personId: z.string().trim().min(1).optional(),
    organizationId: z.string().trim().min(1).optional(),
    editionId: z.string().trim().min(1).optional(),
    title: z.string().trim().max(160).optional(),
    ownerId: z.string().trim().min(1).optional(),
    dueAt: bogotaDateTime.optional(),
  })
  .refine((input) => Boolean(input.personId) !== Boolean(input.organizationId), {
    path: ["personId"],
    message: t("T-974"),
  });

type CardInput = z.infer<typeof cardInputSchema>;

export const cardUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  ownerId: z.string().trim().min(1).optional(),
  dueAt: bogotaDateTime.optional(),
  amount: z.coerce.number().min(0).max(999_999_999_999).optional(),
  counterpart: z.string().trim().max(2000).optional(),
});

type CardUpdateInput = z.infer<typeof cardUpdateSchema>;

interface CardView extends CardRecord {
  subjectName: string;
  subjectHref: string;
  editionName: string | null;
  ownerName: string | null;
  pipelineName: string;
  pipelineKind: PipelineKind;
  stageName: string;
  stageIsWon: boolean;
  stageIsLost: boolean;
}

interface BoardColumn {
  id: string;
  name: string;
  sortOrder: number;
  isWon: boolean;
  isLost: boolean;
  cards: CardView[];
}

function subjectOf(
  row: CardRecord,
  people: Awaited<ReturnType<typeof getPeopleByIds>>,
  organizations: Map<string, string>,
): Pick<CardView, "subjectName" | "subjectHref"> {
  if (row.personId) {
    return {
      subjectName: people.get(row.personId)?.fullName ?? "",
      subjectHref: `/admin/personas/${row.personId}`,
    };
  }
  return {
    subjectName: organizations.get(row.organizationId ?? "") ?? "",
    subjectHref: `/admin/organizaciones/${row.organizationId}`,
  };
}

async function toCardViews(rows: CardRecord[]): Promise<CardView[]> {
  if (rows.length === 0) {
    return [];
  }
  const db = getDb();
  const [people, organizations, pipelines, stages, editions] = await Promise.all([
    getPeopleByIds(rows.flatMap((row) => [row.personId, row.ownerId])),
    organizationNames(uniqueIds(rows.map((row) => row.organizationId))),
    db
      .select()
      .from(pipeline)
      .where(inArray(pipeline.id, uniqueIds(rows.map((row) => row.pipelineId)))),
    db
      .select()
      .from(pipelineStage)
      .where(inArray(pipelineStage.id, uniqueIds(rows.map((row) => row.stageId)))),
    rows.some((row) => row.editionId) ? listEditionOptions() : [],
  ]);
  const pipelineById = new Map(pipelines.map((row) => [row.id, row]));
  const stageById = new Map(stages.map((row) => [row.id, row]));
  const editionById = new Map(editions.map((row) => [row.id, row.label]));
  return rows.map((row) => {
    const stage = stageById.get(row.stageId);
    const pipelineRow = pipelineById.get(row.pipelineId);
    return {
      ...row,
      ...subjectOf(row, people, organizations),
      editionName: row.editionId ? (editionById.get(row.editionId) ?? null) : null,
      ownerName: row.ownerId ? (people.get(row.ownerId)?.fullName ?? null) : null,
      pipelineName: pipelineRow?.name ?? "",
      pipelineKind: pipelineRow?.kind ?? "CUSTOM",
      stageName: stage?.name ?? "",
      stageIsWon: stage?.isWon ?? false,
      stageIsLost: stage?.isLost ?? false,
    };
  });
}

/** El tablero completo: etapas en orden con sus tarjetas, primero la que más lleva en su etapa. */
export async function getBoard(pipelineId: string): Promise<BoardColumn[]> {
  const [stages, rows] = await Promise.all([
    listStages(pipelineId),
    getDb()
      .select()
      .from(card)
      .where(eq(card.pipelineId, pipelineId))
      .orderBy(asc(card.enteredStageAt)),
  ]);
  const cards = await toCardViews(rows);
  return stages.map((stage) => ({
    id: stage.id,
    name: stage.name,
    sortOrder: stage.sortOrder,
    isWon: stage.isWon,
    isLost: stage.isLost,
    cards: cards.filter((item) => item.stageId === stage.id),
  }));
}

export async function getCard(id: string): Promise<CardView | null> {
  const rows = await getDb().select().from(card).where(eq(card.id, id)).limit(1);
  return (await toCardViews(rows))[0] ?? null;
}

export async function listCardsByPerson(personId: string): Promise<CardView[]> {
  const rows = await getDb()
    .select()
    .from(card)
    .where(eq(card.personId, personId))
    .orderBy(desc(card.createdAt));
  return toCardViews(rows);
}

export async function listCardsByOrganization(organizationId: string): Promise<CardView[]> {
  const rows = await getDb()
    .select()
    .from(card)
    .where(eq(card.organizationId, organizationId))
    .orderBy(desc(card.createdAt));
  return toCardViews(rows);
}

export interface BoardSummary {
  pipelineId: string;
  name: string;
  kind: string;
  stages: Array<{ name: string; open: number }>;
}

/** Tarjetas abiertas por pipeline y etapa (tablero del admin). */
export async function listBoardSummaries(): Promise<BoardSummary[]> {
  const db = getDb();
  const [pipelines, stages, rows] = await Promise.all([
    db.select().from(pipeline).where(eq(pipeline.isArchived, false)).orderBy(asc(pipeline.name)),
    db.select().from(pipelineStage).orderBy(asc(pipelineStage.sortOrder)),
    db.select({ stageId: card.stageId }).from(card).where(isNull(card.closedAt)),
  ]);
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.stageId, (counts.get(row.stageId) ?? 0) + 1);
  }
  return pipelines.map((pipelineRow) => ({
    pipelineId: pipelineRow.id,
    name: pipelineRow.name,
    kind: pipelineRow.kind,
    stages: stages
      .filter((stage) => stage.pipelineId === pipelineRow.id && isOpenStage(stage))
      .map((stage) => ({ name: stage.name, open: counts.get(stage.id) ?? 0 })),
  }));
}

async function requirePipeline(ctx: CommandContext, pipelineId: string) {
  const pipelineRow = await requireRow(
    ctx.tx.select().from(pipeline).where(eq(pipeline.id, pipelineId)),
  );
  if (pipelineRow.isArchived) {
    throw new DomainError(t("T-995"));
  }
  return pipelineRow;
}

const isOpenStage = (stage: { isWon: boolean; isLost: boolean }) => !stage.isWon && !stage.isLost;

/**
 * La primera etapa abierta, o la primera si todas cierran, tomada con el mismo candado compartido de
 * `moveCard` (ADR-118, ADR-122): guardar su marca espera a esta tarjeta, y dos tarjetas nuevas no se
 * esperan entre sí. Si mientras esperaba la etapa cambió de marca o se borró, se elige de nuevo.
 */
async function firstStage(
  ctx: CommandContext,
  pipelineId: string,
): Promise<typeof pipelineStage.$inferSelect> {
  const stages = await listStages(pipelineId, ctx.tx);
  const chosen = stages.find(isOpenStage) ?? stages[0];
  if (!chosen) {
    throw new DomainError(t("T-032"));
  }
  const [taken] = await ctx.tx
    .select()
    .from(pipelineStage)
    .where(eq(pipelineStage.id, chosen.id))
    .for("share");
  if (!taken || isOpenStage(taken) !== isOpenStage(chosen)) {
    return firstStage(ctx, pipelineId);
  }
  return taken;
}

interface SubmissionOrigin {
  /** La respuesta que originó la tarjeta (una por respuesta). */
  submissionId: string;
  /** Etapa de la persona ya conocida por quien llama (una creada en esta transacción no se relee). */
  personStage: string | null;
}

/** El nombre del sujeto y, si es una persona, su etapa. */
async function requireSubject(
  ctx: CommandContext,
  input: CardInput,
  knownStage: string | null,
): Promise<{ name: string; personStage: string | null }> {
  if (input.personId) {
    const person = await getPersonRecord(input.personId);
    if (!person && !knownStage) {
      throw new DomainError(t("T-032"), "personId");
    }
    return {
      name: person ? `${person.firstName} ${person.lastName}`.trim() : "",
      personStage: knownStage ?? person?.stage ?? null,
    };
  }
  if (!input.organizationId) {
    return { name: "", personStage: null };
  }
  const name = (await organizationNames([input.organizationId], ctx.tx)).get(input.organizationId);
  if (name === undefined) {
    throw new DomainError(t("T-032"), "organizationId");
  }
  return { name, personStage: null };
}

/**
 * Sin título propio, la tarjeta se llama como su sujeto, con la edición si es de una, o como el
 * pipeline si el sujeto no tiene nombre.
 */
async function cardTitle(
  input: CardInput,
  subjectName: string,
  pipelineName: string,
): Promise<string> {
  const title = input.title?.trim();
  if (title) {
    return title;
  }
  const edition = input.editionId ? await getEdition(input.editionId) : null;
  return edition ? `${subjectName} · ${edition.name}` : subjectName || pipelineName;
}

async function insertCard(
  ctx: CommandContext,
  pipelineRow: typeof pipeline.$inferSelect,
  stage: typeof pipelineStage.$inferSelect,
  input: CardInput,
  origin: SubmissionOrigin | null,
): Promise<{ id: string; created: boolean }> {
  const { name, personStage } = await requireSubject(ctx, input, origin?.personStage ?? null);
  const values = {
    pipelineId: pipelineRow.id,
    stageId: stage.id,
    personId: input.personId ?? null,
    organizationId: input.organizationId ?? null,
    editionId: input.editionId ?? null,
    submissionId: origin?.submissionId ?? null,
    ownerId: input.ownerId ?? null,
    title: await cardTitle(input, name, pipelineRow.name),
    dueAt: input.dueAt ?? null,
    closedAt: closedAtForStage(stage),
    createdById: ctx.actor.personId,
  };
  const [row] = await ctx.tx
    .insert(card)
    .values(values)
    .onConflictDoNothing({
      target: card.submissionId,
      where: sql`${card.submissionId} is not null`,
    })
    .returning({ id: card.id });
  if (!row) {
    // Ya había una tarjeta para esa respuesta (el handler del outbox se procesó dos veces).
    const [existing] = await ctx.tx
      .select({ id: card.id })
      .from(card)
      .where(eq(card.submissionId, origin?.submissionId ?? ""))
      .limit(1);
    return { id: existing?.id ?? "", created: false };
  }
  if (pipelineRow.kind === "ADMISSION" && input.personId && personStage === "PROSPECT") {
    await markApplicant(ctx, input.personId);
  }
  await ctx.audit({
    action: "card.created",
    entityType: "card",
    entityId: row.id,
    after: {
      pipelineId: pipelineRow.id,
      stageId: stage.id,
      personId: values.personId,
      organizationId: values.organizationId,
    },
  });
  await ctx.emit(
    eventOf(cardCreated, {
      actorId: ctx.actor.personId,
      cardId: row.id,
      pipelineId: pipelineRow.id,
      pipelineName: pipelineRow.name,
      stageName: stage.name,
      personId: values.personId,
      organizationId: values.organizationId,
    }),
  );
  return { id: row.id, created: true };
}

/** Tarjeta nueva desde el kanban, la Persona 360 o la organización, en la primera etapa abierta. */
export async function createCard(
  ctx: CommandContext,
  pipelineId: string,
  input: CardInput,
): Promise<{ id: string }> {
  const pipelineRow = await requirePipeline(ctx, pipelineId);
  const stage = await firstStage(ctx, pipelineId);
  const created = await insertCard(ctx, pipelineRow, stage, input, null);
  return { id: created.id };
}

/**
 * Tarjeta desde una respuesta de formulario (handler de `submission.received`): idempotente por
 * `card_submission_unique`; un pipeline archivado o inexistente no crea nada.
 */
export async function createCardFromSubmission(
  ctx: CommandContext,
  input: { pipelineId: string; submissionId: string; personId: string; personStage: string | null },
): Promise<{ id: string; created: boolean } | null> {
  const [pipelineRow] = await ctx.tx
    .select()
    .from(pipeline)
    .where(eq(pipeline.id, input.pipelineId));
  if (!pipelineRow || pipelineRow.isArchived) {
    return null;
  }
  const stage = await firstStage(ctx, input.pipelineId);
  return insertCard(
    ctx,
    pipelineRow,
    stage,
    { personId: input.personId },
    { submissionId: input.submissionId, personStage: input.personStage },
  );
}

async function requireCard(ctx: CommandContext, cardId: string): Promise<CardRecord> {
  return requireRow(ctx.tx.select().from(card).where(eq(card.id, cardId)).for("update"));
}

/**
 * Mueve la tarjeta; llegar a ganada o perdida estampa `closedAt` y volver lo limpia. En admisión la
 * etapa ganada exige membresía (T-991); un patrocinio ganado abre la tarea de seguimiento (T-994).
 */
export async function moveCard(
  ctx: CommandContext,
  cardId: string,
  stageId: string,
  options: { knownMember?: boolean } = {},
): Promise<void> {
  const row = await requireCard(ctx, cardId);
  const [pipelineRow] = await ctx.tx.select().from(pipeline).where(eq(pipeline.id, row.pipelineId));
  // La etapa de destino se lee con candado compartido: guardar su marca de ganada o perdida espera
  // a este movimiento, y este espera a una marca sin confirmar.
  const [target] = await ctx.tx
    .select()
    .from(pipelineStage)
    .where(eq(pipelineStage.id, stageId))
    .for("share");
  const [from] = await ctx.tx.select().from(pipelineStage).where(eq(pipelineStage.id, row.stageId));
  if (!pipelineRow || !target || target.pipelineId !== row.pipelineId) {
    throw new DomainError(t("T-032"), "stageId");
  }
  if (target.id === row.stageId) {
    return;
  }
  if (pipelineRow.kind === "ADMISSION" && target.isWon && row.personId && !options.knownMember) {
    requireFound(
      await getMembershipRef(row.personId),
      t("T-991", { etapa: target.name }),
      "stageId",
    );
  }
  const now = new Date();
  const closedAt = closedAtForStage(target, now);
  await ctx.tx
    .update(card)
    .set({ stageId: target.id, enteredStageAt: now, closedAt })
    .where(eq(card.id, cardId));
  if (pipelineRow.kind === "SPONSORSHIP" && target.isWon && row.organizationId) {
    const name = (await organizationNames([row.organizationId], ctx.tx)).get(row.organizationId);
    await openTaskForReason(ctx, {
      reason: { type: "SPONSORSHIP_WON", cardId, organizationId: row.organizationId },
      title: t("T-994", { organización: name ?? row.title }),
      assigneeId: row.ownerId,
      due: null,
      requestedById: ctx.actor.personId,
    });
  }
  await ctx.audit({
    action: "card.moved",
    entityType: "card",
    entityId: cardId,
    before: { stageId: row.stageId },
    after: { stageId: target.id, closedAt },
  });
  await ctx.emit(
    eventOf(cardMoved, {
      actorId: ctx.actor.personId,
      cardId,
      pipelineId: pipelineRow.id,
      pipelineName: pipelineRow.name,
      fromStageName: from?.name ?? "",
      stageName: target.name,
      won: target.isWon,
      lost: target.isLost,
      personId: row.personId,
      organizationId: row.organizationId,
    }),
  );
}

async function updateCard(
  ctx: CommandContext,
  cardId: string,
  input: CardUpdateInput,
  scope: PipelineScope,
): Promise<void> {
  const row = await requireCard(ctx, cardId);
  assertInPipeline(row, scope);
  const fields = {
    ...row.fields,
    ...(input.counterpart !== undefined ? { counterpart: input.counterpart } : {}),
  };
  await ctx.tx
    .update(card)
    .set({
      title: input.title,
      ownerId: input.ownerId ?? null,
      dueAt: input.dueAt ?? null,
      amount: input.amount ?? null,
      fields,
    })
    .where(eq(card.id, cardId));
  await ctx.audit({
    action: "card.updated",
    entityType: "card",
    entityId: cardId,
    before: {
      title: row.title,
      ownerId: row.ownerId,
      dueAt: row.dueAt,
      amount: row.amount,
      fields: row.fields,
    },
    after: { ...input, fields },
  });
}

/**
 * "Dar de alta" desde la tarjeta: `people.admitPerson` y la tarjeta a la etapa ganada en la misma
 * transacción.
 */
async function admitFromCard(
  ctx: CommandContext,
  cardId: string,
  input: AdmitInput,
  scope: PipelineScope,
): Promise<{ membershipId: string }> {
  const row = await requireCard(ctx, cardId);
  assertInPipeline(row, scope);
  const [pipelineRow] = await ctx.tx.select().from(pipeline).where(eq(pipeline.id, row.pipelineId));
  if (!pipelineRow || pipelineRow.kind !== "ADMISSION" || !row.personId) {
    throw new DomainError(t("T-032"));
  }
  const result = await admitPerson(ctx, row.personId, input);
  const [won] = await ctx.tx
    .select()
    .from(pipelineStage)
    .where(and(eq(pipelineStage.pipelineId, pipelineRow.id), eq(pipelineStage.isWon, true)))
    .orderBy(asc(pipelineStage.sortOrder))
    .limit(1);
  if (won) {
    await moveCard(ctx, cardId, won.id, { knownMember: true });
  }
  return result;
}

/** La tarjeta de la página, leída sin tomarla: ni su pipeline ni su sujeto cambian nunca. */
async function cardOfPage(
  ctx: CommandContext,
  cardId: string,
  scope: PipelineScope,
): Promise<CardRecord> {
  const row = await requireRow(ctx.tx.select().from(card).where(eq(card.id, cardId)));
  assertInPipeline(row, scope);
  return row;
}

/** Nota sobre el sujeto de la tarjeta, persona u organización, desde la página de su pipeline. */
async function addCardNote(
  ctx: CommandContext,
  cardId: string,
  body: string,
  scope: PipelineScope,
): Promise<{ id: string }> {
  const row = await cardOfPage(ctx, cardId, scope);
  if (row.personId) {
    return addNote(ctx, row.personId, body);
  }
  if (row.organizationId) {
    return addOrganizationNote(ctx, row.organizationId, body);
  }
  // `card_one_subject` no deja una tarjeta sin sujeto: si apareciera, no hay ficha donde escribir.
  throw new DomainError(t("T-032"));
}

/** Lo que la página escribe de una tarea de la tarjeta; el sujeto y la tarjeta los pone el comando. */
export const cardTaskInputSchema = taskInputSchema.pick({
  title: true,
  assigneeId: true,
  dueAt: true,
});

type CardTaskInput = z.infer<typeof cardTaskInputSchema>;

/** Tarea ligada a la tarjeta y a su sujeto, desde la página de su pipeline. */
async function createCardTask(
  ctx: CommandContext,
  cardId: string,
  input: CardTaskInput,
  scope: PipelineScope,
): Promise<{ id: string }> {
  const row = await cardOfPage(ctx, cardId, scope);
  return createTask(ctx, {
    title: input.title,
    kind: "GENERAL",
    assigneeId: input.assigneeId,
    dueAt: input.dueAt,
    personId: row.personId ?? undefined,
    organizationId: row.organizationId ?? undefined,
    cardId: row.id,
  });
}

// Wrappers con transacción para las páginas.

export function createCardAs(
  actor: Actor,
  pipelineId: string,
  input: CardInput,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createCard(ctx, pipelineId, input));
}

export function moveCardAs(actor: Actor, cardId: string, stageId: string): Promise<void> {
  return runCommand(actor, (ctx) => moveCard(ctx, cardId, stageId));
}

export function updateCardAs(
  actor: Actor,
  cardId: string,
  input: CardUpdateInput,
  scope: PipelineScope,
): Promise<void> {
  return runCommand(actor, (ctx) => updateCard(ctx, cardId, input, scope));
}

export function admitFromCardAs(
  actor: Actor,
  cardId: string,
  input: AdmitInput,
  scope: PipelineScope,
): Promise<{ membershipId: string }> {
  return runCommand(actor, (ctx) => admitFromCard(ctx, cardId, input, scope));
}

export function addCardNoteAs(
  actor: Actor,
  cardId: string,
  body: string,
  scope: PipelineScope,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => addCardNote(ctx, cardId, body, scope));
}

export function createCardTaskAs(
  actor: Actor,
  cardId: string,
  input: CardTaskInput,
  scope: PipelineScope,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createCardTask(ctx, cardId, input, scope));
}
