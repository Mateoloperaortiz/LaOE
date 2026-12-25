"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formChecked, formRaw, formText } from "@/app/_lib/form";
import { getEdition } from "@/modules/events";
import {
  addMacroeventDirectorAs,
  MACROEVENT_ROLE_CODES,
  removeAppointmentAs,
  requireEditionTerm,
} from "@/modules/people";
import { recordIdSchema } from "@/shared/lib/record-id";

// Mesa directiva de una edición (ADR-060): ADMIN registra el resultado de la elección de la
// Asamblea; el cargo queda en el término que contiene la fecha de la edición, y si ese término
// todavía no existe no se nombra (ADR-118).

const addSchema = z.object({
  eventId: recordIdSchema,
  editionId: recordIdSchema,
  personId: recordIdSchema,
  roleCode: z.enum(MACROEVENT_ROLE_CODES),
  coDirector: z.boolean(),
});

const removeSchema = z.object({
  eventId: recordIdSchema,
  editionId: recordIdSchema,
  appointmentId: recordIdSchema,
});

function fail(back: string, message: string): never {
  redirect(`${back}?error=${encodeURIComponent(message)}`);
}

function saved(back: string): never {
  revalidatePath(back);
  redirect(`${back}?guardado=1`);
}

/** La mesa que nombra el formulario y el ADMIN que la cambia. */
async function boardForm(formData: FormData) {
  const eventId = formRaw(formData, "eventId");
  const editionId = formRaw(formData, "editionId");
  const back = `/admin/eventos/${eventId}/ediciones/${editionId}/mesa`;
  return { eventId, editionId, back, actor: await requireAdminContext(back) };
}

export async function addDirectorAction(formData: FormData): Promise<void> {
  const { eventId, editionId, back, actor } = await boardForm(formData);
  const parsed = addSchema.safeParse({
    eventId,
    editionId,
    personId: formRaw(formData, "personId"),
    roleCode: formRaw(formData, "roleCode"),
    coDirector: formChecked(formData, "coDirector"),
  });
  const edition = parsed.success ? await getEdition(editionId) : null;
  if (!parsed.success || edition?.eventId !== eventId) fail(back, "T-260");
  const overrideReason = formText(formData, "overrideReason");
  try {
    const term = await requireEditionTerm(edition.startsAt);
    const { personId, roleCode, coDirector } = parsed.data;
    await addMacroeventDirectorAs(
      actor,
      { editionId, termId: term.id, personId, roleCode, coDirector },
      overrideReason ? { reason: overrideReason } : undefined,
    );
  } catch (error) {
    fail(back, rejectionMessage(error));
  }
  saved(back);
}

export async function removeDirectorAction(formData: FormData): Promise<void> {
  const { eventId, editionId, back, actor } = await boardForm(formData);
  const parsed = removeSchema.safeParse({
    eventId,
    editionId,
    appointmentId: formRaw(formData, "appointmentId"),
  });
  if (!parsed.success) fail(back, "T-260");
  try {
    await removeAppointmentAs(actor, parsed.data.appointmentId, { editionId });
  } catch (error) {
    fail(back, rejectionMessage(error));
  }
  saved(back);
}
