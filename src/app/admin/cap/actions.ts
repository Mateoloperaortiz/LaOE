"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAreaContext } from "@/app/_authz/admin-area";
import { attempt } from "@/app/_lib/action";
import { formRaw, formRecordId, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  assignCompanionAs,
  closeEditionFollowUpAs,
  FOLLOW_UP_KINDS,
  questionsFromText,
  saveCapEntryAs,
  saveEditionEntryAs,
  saveTemplateAs,
} from "@/modules/permanence";
import { t } from "@/shared/copy";

// La bitácora del CAP (ADR-197): asignar acompañantes, escribir el plan del mes o una nota de
// reunión, y cambiar las preguntas de los formatos. El dominio comprueba quién puede; la acción lee
// el formulario y vuelve con lo que pasó.

const SLUG = /^[a-z0-9-]{1,60}$/;

async function run(back: string, work: () => Promise<unknown>): Promise<void> {
  await attempt(back, work, t("T-260"));
  revalidatePath("/admin/cap", "layout");
  redirect(withQuery(back, { guardado: "1" }));
}

export async function assignCompanionAction(formData: FormData): Promise<void> {
  const actor = await requireAreaContext("/admin/cap");
  const committeeId = formRecordId(formData, "committeeId", "/admin/cap");
  const personId = formText(formData, "personId")
    ? formRecordId(formData, "personId", "/admin/cap")
    : null;
  await run("/admin/cap", () => assignCompanionAs(actor, committeeId, personId));
}

export async function saveCapEntryAction(formData: FormData): Promise<void> {
  const slug = formText(formData, "slug");
  if (!SLUG.test(slug)) redirect("/admin/cap");
  const back = `/admin/cap/${slug}`;
  const actor = await requireAreaContext(back);
  const kind = formText(formData, "kind") === "CAP_PLAN" ? "CAP_PLAN" : "CAP_MEETING";
  await run(back, () =>
    saveCapEntryAs(actor, {
      committeeId: formText(formData, "committeeId"),
      kind,
      ...(kind === "CAP_PLAN"
        ? { month: formText(formData, "month") }
        : { occurredOn: formText(formData, "occurredOn") }),
      answers: formData.getAll("answers").map(String),
    }),
  );
}

export async function saveTemplateAction(formData: FormData): Promise<void> {
  const actor = await requireAreaContext("/admin/cap/plantillas");
  await run("/admin/cap/plantillas", () =>
    saveTemplateAs(actor, {
      kind: z.enum(FOLLOW_UP_KINDS).parse(formText(formData, "kind")),
      roleCode: formText(formData, "roleCode") || null,
      questions: questionsFromText(formRaw(formData, "questions")),
    }),
  );
}

/** El plan del mes o una reunión con Desarrollo Estudiantil de una edición. */
export async function saveEditionEntryAction(formData: FormData): Promise<void> {
  const editionId = formRecordId(formData, "editionId", "/admin/cap/ediciones");
  const back = `/admin/cap/ediciones/${editionId}`;
  const actor = await requireAreaContext(back);
  const kind = formText(formData, "kind") === "EDITION_PLAN" ? "EDITION_PLAN" : "EDITION_MEETING";
  await run(back, () =>
    saveEditionEntryAs(actor, {
      editionId,
      kind,
      ...(kind === "EDITION_PLAN"
        ? { month: formText(formData, "month") }
        : { occurredOn: formText(formData, "occurredOn") }),
      answers: formData.getAll("answers").map(String),
    }),
  );
}

/** Cerrar el seguimiento de una edición: sin todos los empalmes, el dominio no lo deja. */
export async function closeEditionAction(formData: FormData): Promise<void> {
  const editionId = formRecordId(formData, "editionId", "/admin/cap/ediciones");
  const back = `/admin/cap/ediciones/${editionId}`;
  const actor = await requireAreaContext(back);
  await run(back, () => closeEditionFollowUpAs(actor, editionId));
}
