"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formOptional, formText } from "@/app/_lib/form";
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

const idSchema = z.string().regex(/^[a-z0-9-]+$/);

type Query = Record<string, string>;

function back(pipelineId: string, extra: Query = {}): string {
  return withQuery(`/admin/pipelines/${pipelineId}`, extra);
}

function failed(pipelineId: string, panel: Query, error: unknown): never {
  redirect(back(pipelineId, { ...panel, error: rejectionMessage(error) }));
}

/** El formulario no pasó su esquema: vuelve al panel con el primer mensaje. */
function invalid(pipelineId: string, panel: Query, error: z.ZodError, fallback = ""): never {
  redirect(back(pipelineId, { ...panel, error: error.issues[0]?.message ?? fallback }));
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
  try {
    await command();
  } catch (error) {
    failed(pipelineId, panel, error);
  }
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
  try {
    await moveCardAs(actor, cardId, stageId);
  } catch (error) {
    redirect(
      `${returnTo}${returnTo.includes("?") ? "&" : "?"}error=${encodeURIComponent(rejectionMessage(error))}`,
    );
  }
  revalidatePath(`/admin/pipelines/${card.pipelineId}`);
  redirect(`${returnTo}${returnTo.includes("?") ? "&" : "?"}movida=${stageId}`);
}

export async function createCardAction(formData: FormData): Promise<void> {
  const { pipelineId, actor } = await pipelineOf(formData);
  const subject = formText(formData, "subject"); // "person:<id>" u "organization:<id>"
  const [kind, subjectId] = subject.split(":");
  const parsed = cardInputSchema.safeParse({
    personId: kind === "person" ? subjectId : undefined,
    organizationId: kind === "organization" ? subjectId : undefined,
    editionId: formOptional(formData, "editionId"),
    title: formOptional(formData, "title"),
    ownerId: formOptional(formData, "ownerId"),
    dueAt: formOptional(formData, "dueAt"),
  });
  if (!parsed.success) {
    invalid(pipelineId, { nueva: "1" }, parsed.error, t("T-974"));
  }
  try {
    const created = await createCardAs(actor, pipelineId, parsed.data);
    done(pipelineId, { tarjeta: created.id });
  } catch (error) {
    failed(pipelineId, { nueva: "1" }, error);
  }
}

export async function updateCardAction(formData: FormData): Promise<void> {
  const { pipelineId, cardId, panel, actor } = await cardOf(formData);
  const parsed = cardUpdateSchema.safeParse({
    title: formText(formData, "title"),
    ownerId: formOptional(formData, "ownerId"),
    dueAt: formOptional(formData, "dueAt"),
    amount: formOptional(formData, "amount"),
    counterpart: formData.has("counterpart") ? formText(formData, "counterpart") : undefined,
  });
  if (!parsed.success) {
    invalid(pipelineId, panel, parsed.error);
  }
  await save(pipelineId, panel, () => updateCardAs(actor, cardId, parsed.data, { pipelineId }));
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
  const parsed = cardTaskInputSchema.safeParse({
    title: formText(formData, "title"),
    assigneeId: formOptional(formData, "assigneeId"),
    dueAt: formOptional(formData, "dueAt"),
  });
  if (!parsed.success) {
    invalid(pipelineId, panel, parsed.error);
  }
  await save(pipelineId, panel, () => createCardTaskAs(actor, cardId, parsed.data, { pipelineId }));
}

export async function admitFromCardAction(formData: FormData): Promise<void> {
  const { pipelineId, cardId, panel, actor } = await cardOf(formData);
  const parsed = admitInputSchema.safeParse({
    termId: formText(formData, "termId"),
    committeeIds: formData
      .getAll("committeeIds")
      .filter((item): item is string => typeof item === "string" && item !== ""),
  });
  if (!parsed.success) {
    redirect(
      back(pipelineId, { tarjeta: cardId, alta: "1", error: t("T-451", { min: 1, max: 3 }) }),
    );
  }
  await save(
    pipelineId,
    { ...panel, alta: "1" },
    () => admitFromCardAs(actor, cardId, parsed.data, { pipelineId }),
    { ...panel, alta: "ok" },
  );
}

export async function saveStageAction(formData: FormData): Promise<void> {
  const { pipelineId, actor } = await pipelineOf(formData);
  const stageId = formOptional(formData, "stageId") ?? null;
  const parsed = stageInputSchema.safeParse({
    name: formText(formData, "name"),
    isWon: formData.get("isWon") === "on",
    isLost: formData.get("isLost") === "on",
  });
  if (!parsed.success) {
    invalid(pipelineId, STAGES, parsed.error);
  }
  await save(pipelineId, STAGES, () =>
    saveStageAs(
      actor,
      pipelineId,
      stageId && idSchema.safeParse(stageId).success ? stageId : null,
      parsed.data,
    ),
  );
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
