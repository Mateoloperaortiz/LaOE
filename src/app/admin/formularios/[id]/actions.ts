"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, validInput } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formChecked, formIds, formLines, formText, idSchema } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { FIELD_TYPES, getFormView, setFormActionsAs, setFormFieldsAs } from "@/modules/forms";
import { t } from "@/shared/copy";

// Constructor de formularios (ADR-037): campos y acciones se guardan completos en cada escritura;
// el dominio valida claves únicas, opciones y las acciones que exigen crear la persona.

const keySchema = z.string().regex(/^[a-z0-9_]{1,40}$/);

function back(formId: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/formularios/${formId}`, extra);
}

async function load(formId: string) {
  const actor = await requireAdminContext(back(formId));
  const view = await getFormView(formId);
  if (!view) {
    redirect("/admin/formularios");
  }
  return { actor, view };
}

/** Corre el comando y vuelve al constructor con lo que pasó. */
async function finish(
  formId: string,
  saved: "campos" | "acciones",
  command: () => Promise<unknown>,
  failedAt = back(formId),
): Promise<never> {
  await attempt(failedAt, command);
  revalidatePath(`/admin/formularios/${formId}`);
  redirect(back(formId, { guardado: saved }));
}

export async function saveFieldAction(formData: FormData): Promise<void> {
  const formId = idSchema.parse(formData.get("formId"));
  const { actor, view } = await load(formId);
  const original = formText(formData, "originalKey");
  const panel = back(formId, { campo: original || "nuevo" });
  const key = validInput(panel, keySchema.safeParse(formText(formData, "key")), t("T-925"));
  const type = formText(formData, "type");
  const field = {
    key,
    label: formText(formData, "label"),
    type: (FIELD_TYPES as readonly string[]).includes(type) ? type : "TEXT",
    required: formChecked(formData, "required"),
    help: formText(formData, "help") || undefined,
    options: formLines(formData, "options"),
  };
  const current = view.parsedFields;
  const index = original ? current.findIndex((item) => item.key === original) : -1;
  const next =
    index >= 0 ? current.map((item, i) => (i === index ? field : item)) : [...current, field];
  await finish(formId, "campos", () => setFormFieldsAs(actor, formId, next), panel);
}

export async function deleteFieldAction(formData: FormData): Promise<void> {
  const formId = idSchema.parse(formData.get("formId"));
  const key = formText(formData, "key");
  const { actor, view } = await load(formId);
  const fields = view.parsedFields.filter((item) => item.key !== key);
  await finish(formId, "campos", () => setFormFieldsAs(actor, formId, fields));
}

export async function moveFieldAction(formData: FormData): Promise<void> {
  const formId = idSchema.parse(formData.get("formId"));
  const key = formText(formData, "key");
  const direction = formText(formData, "direction") === "up" ? -1 : 1;
  const { actor, view } = await load(formId);
  const fields = [...view.parsedFields];
  const index = fields.findIndex((item) => item.key === key);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= fields.length) {
    redirect(back(formId));
  }
  const [moved] = fields.splice(index, 1);
  if (moved) {
    fields.splice(target, 0, moved);
  }
  await finish(formId, "campos", () => setFormFieldsAs(actor, formId, fields));
}

export async function saveActionsAction(formData: FormData): Promise<void> {
  const formId = idSchema.parse(formData.get("formId"));
  const { actor } = await load(formId);
  const actions = {
    createPerson: formChecked(formData, "createPerson"),
    pipelineId: formText(formData, "pipelineId") || undefined,
    editionId: formText(formData, "editionId") || undefined,
    tagIds: formIds(formData, "tagIds"),
  };
  await finish(formId, "acciones", () => setFormActionsAs(actor, formId, actions));
}
