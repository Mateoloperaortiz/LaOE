"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt, firstIssue, validInput } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formChecked, formIds, formOptional, formText, idSchema } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  addCardNoteAs,
  admitFromCardAs,
  cardInputSchema,
  cardTaskInputSchema,
  cardUpdateSchema,
  createCardAs,
  createCardTaskAs,
  deleteStageAs,
  getCard,
  moveCardAs,
  moveStageAs,
  saveStageAs,
  stageInputSchema,
  updateCardAs,
} from "@/modules/crm";
import { safeNextPath } from "@/modules/identity";
import { admitInputSchema } from "@/modules/people";
import { t } from "@/shared/copy";

// Kanban de un pipeline (ADR-037): mover (selector o arrastre), tarjeta nueva, datos de la tarjeta,
// notas y tareas sobre el sujeto, etapas y "dar de alta" en admisión.

type Query = Record<string, string>;

function back(pipelineId: string, extra: Query = {}): string {
  return withQuery(`/admin/pipelines/${pipelineId}`, extra);
}

function done(pipelineId: string, extra: Query): never {
  revalidatePath(`/admin/pipelines/${pipelineId}`);
  redirect(back(pipelineId, { guardado: "1", ...extra }));
}

/** Corre el comando y vuelve al panel: con el rechazo del dominio o con lo guardado. */
async function save(
  pipelineId: string,
  panel: Query,
  command: () => Promise<unknown>,
  saved: Query = panel,
): Promise<never> {
  await attempt(back(pipelineId, panel), command);
  done(pipelineId, saved);
}

/** El pipeline que nombra el formulario y quien actúa sobre él. */
async function pipelineOf(formData: FormData) {
  const pipelineId = idSchema.parse(formData.get("pipelineId"));
  return { pipelineId, actor: await requireAdminContext(back(pipelineId)) };
}

async function cardOf(formData: FormData) {
  const cardId = idSchema.parse(formData.get("cardId"));
  return { cardId, panel: { tarjeta: cardId }, ...(await pipelineOf(formData)) };
}

async function stageOf(formData: FormData) {
  const stageId = idSchema.parse(formData.get("stageId"));
  return { stageId, ...(await pipelineOf(formData)) };
}

const STAGES: Query = { etapas: "1" };

export async function moveCardAction(formData: FormData): Promise<void> {
  const cardId = idSchema.parse(formData.get("cardId"));
  const stageId = idSchema.parse(formData.get("stageId"));
  const card = await getCard(cardId);
  if (!card) {
    redirect("/admin/pipelines");
  }
  const actor = await requireAdminContext(back(card.pipelineId));
  const returnTo = safeNextPath(formData.get("returnTo"), back(card.pipelineId));
  await attempt(returnTo, () => moveCardAs(actor, cardId, stageId));
  revalidatePath(`/admin/pipelines/${card.pipelineId}`);
  redirect(withQuery(returnTo, { movida: stageId }));
}

export async function createCardAction(formData: FormData): Promise<void> {
  const { pipelineId, actor } = await pipelineOf(formData);
  const subject = formText(formData, "subject"); // "person:<id>" u "organization:<id>"
  const [kind, subjectId] = subject.split(":");
  const panel = back(pipelineId, { nueva: "1" });
  const input = validInput(
    panel,
    cardInputSchema.safeParse({
      personId: kind === "person" ? subjectId : undefined,
      organizationId: kind === "organization" ? subjectId : undefined,
      editionId: formOptional(formData, "editionId"),
      title: formOptional(formData, "title"),
      ownerId: formOptional(formData, "ownerId"),
      dueAt: formOptional(formData, "dueAt"),
    }),
    firstIssue,
  );
  const created = await attempt(panel, () => createCardAs(actor, pipelineId, input));
  done(pipelineId, { tarjeta: created.id });
}

export async function updateCardAction(formData: FormData): Promise<void> {
  const { pipelineId, cardId, panel, actor } = await cardOf(formData);
  const input = validInput(
    back(pipelineId, panel),
    cardUpdateSchema.safeParse({
      title: formText(formData, "title"),
      ownerId: formOptional(formData, "ownerId"),
      dueAt: formOptional(formData, "dueAt"),
      amount: formOptional(formData, "amount"),
      counterpart: formData.has("counterpart") ? formText(formData, "counterpart") : undefined,
    }),
    firstIssue,
  );
  await save(pipelineId, panel, () => updateCardAs(actor, cardId, input, { pipelineId }));
}

export async function addCardNoteAction(formData: FormData): Promise<void> {
  const { pipelineId, cardId, panel, actor } = await cardOf(formData);
  const body = formText(formData, "body").slice(0, 4000);
  if (body.length < 2) {
    redirect(back(pipelineId, panel));
  }
  await save(pipelineId, panel, () => addCardNoteAs(actor, cardId, body, { pipelineId }));
}

export async function createCardTaskAction(formData: FormData): Promise<void> {
  const { pipelineId, cardId, panel, actor } = await cardOf(formData);
  const input = validInput(
    back(pipelineId, panel),
    cardTaskInputSchema.safeParse({
      title: formText(formData, "title"),
      assigneeId: formOptional(formData, "assigneeId"),
      dueAt: formOptional(formData, "dueAt"),
    }),
    firstIssue,
  );
  await save(pipelineId, panel, () => createCardTaskAs(actor, cardId, input, { pipelineId }));
}

export async function admitFromCardAction(formData: FormData): Promise<void> {
  const { pipelineId, cardId, panel, actor } = await cardOf(formData);
  const admission = { ...panel, alta: "1" };
  const input = validInput(
    back(pipelineId, admission),
    admitInputSchema.safeParse({
      termId: formText(formData, "termId"),
      committeeIds: formIds(formData, "committeeIds"),
    }),
    t("T-451", { min: 1, max: 3 }),
  );
  await save(pipelineId, admission, () => admitFromCardAs(actor, cardId, input, { pipelineId }), {
    ...panel,
    alta: "ok",
  });
}

export async function saveStageAction(formData: FormData): Promise<void> {
  const { pipelineId, actor } = await pipelineOf(formData);
  const stageId = idSchema.safeParse(formText(formData, "stageId")).data ?? null;
  const input = validInput(
    back(pipelineId, STAGES),
    stageInputSchema.safeParse({
      name: formText(formData, "name"),
      isWon: formChecked(formData, "isWon"),
      isLost: formChecked(formData, "isLost"),
    }),
    firstIssue,
  );
  await save(pipelineId, STAGES, () => saveStageAs(actor, pipelineId, stageId, input));
}

export async function moveStageAction(formData: FormData): Promise<void> {
  const { pipelineId, stageId, actor } = await stageOf(formData);
  const direction = formText(formData, "direction") === "up" ? "up" : "down";
  await save(pipelineId, STAGES, () => moveStageAs(actor, stageId, direction, { pipelineId }));
}

export async function deleteStageAction(formData: FormData): Promise<void> {
  const { pipelineId, stageId, actor } = await stageOf(formData);
  await save(pipelineId, STAGES, () => deleteStageAs(actor, stageId, { pipelineId }));
}
