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
  addContactAs,
  addOrganizationNoteAs,
  createExternalContactAs,
  createTaskAs,
  externalContactSchema,
  removeContactAs,
  setOrganizationTagsAs,
  setPrimaryContactAs,
  taskInputSchema,
} from "@/modules/crm";

// Detalle de una organización (ADR-037): contactos externos, notas, tareas y etiquetas.

const idSchema = z.string().regex(/^[a-z0-9-]+$/);

function back(id: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/organizaciones/${id}`, extra);
}

function done(id: string): never {
  revalidatePath(`/admin/organizaciones/${id}`);
  redirect(back(id, { guardado: "1" }));
}

/** La organización que nombra el formulario y quien actúa sobre ella. */
async function organizationOf(formData: FormData) {
  const id = idSchema.parse(formData.get("organizationId"));
  return { id, actor: await requireAdminContext(back(id)) };
}

async function contactOf(formData: FormData) {
  const organization = await organizationOf(formData);
  return { ...organization, personId: idSchema.parse(formData.get("personId")) };
}

export async function createContactAction(formData: FormData): Promise<void> {
  const { id, actor } = await organizationOf(formData);
  const parsed = externalContactSchema.safeParse({
    firstName: formText(formData, "firstName"),
    lastName: formText(formData, "lastName"),
    email: formText(formData, "email"),
    phone: formOptional(formData, "phone"),
    role: formOptional(formData, "role"),
    isPrimary: formData.get("isPrimary") === "on",
  });
  if (!parsed.success) {
    redirect(back(id, { accion: "contacto", error: parsed.error.issues[0]?.message ?? "" }));
  }
  try {
    await createExternalContactAs(actor, id, parsed.data);
  } catch (error) {
    redirect(back(id, { accion: "contacto", error: rejectionMessage(error) }));
  }
  done(id);
}

export async function linkContactAction(formData: FormData): Promise<void> {
  const { id, actor, personId } = await contactOf(formData);
  try {
    await addContactAs(actor, id, {
      personId,
      role: formOptional(formData, "role"),
      isPrimary: formData.get("isPrimary") === "on",
    });
  } catch (error) {
    redirect(back(id, { accion: "vincular", error: rejectionMessage(error) }));
  }
  done(id);
}

export async function removeContactAction(formData: FormData): Promise<void> {
  const { id, actor, personId } = await contactOf(formData);
  await removeContactAs(actor, id, personId);
  done(id);
}

export async function setPrimaryAction(formData: FormData): Promise<void> {
  const { id, actor, personId } = await contactOf(formData);
  await setPrimaryContactAs(actor, id, personId);
  done(id);
}

export async function addNoteAction(formData: FormData): Promise<void> {
  const { id, actor } = await organizationOf(formData);
  const body = formText(formData, "body");
  if (body.length < 2) {
    redirect(back(id, { accion: "nota" }));
  }
  await addOrganizationNoteAs(actor, id, body.slice(0, 4000));
  done(id);
}

export async function createTaskAction(formData: FormData): Promise<void> {
  const { id, actor } = await organizationOf(formData);
  const parsed = taskInputSchema.safeParse({
    title: formText(formData, "title"),
    assigneeId: formOptional(formData, "assigneeId"),
    dueAt: formOptional(formData, "dueAt"),
    organizationId: id,
  });
  if (!parsed.success) {
    redirect(back(id, { accion: "tarea", error: parsed.error.issues[0]?.message ?? "" }));
  }
  await createTaskAs(actor, parsed.data);
  done(id);
}

export async function setTagsAction(formData: FormData): Promise<void> {
  const { id, actor } = await organizationOf(formData);
  const tagIds = formData
    .getAll("tagIds")
    .filter((item): item is string => typeof item === "string" && item !== "");
  await setOrganizationTagsAs(actor, id, tagIds);
  done(id);
}
