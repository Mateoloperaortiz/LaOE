"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt, firstIssue, validInput } from "@/app/_lib/action";
import { actorContext, requireAdminContext, requireStepUp } from "@/app/_lib/actor";
import { formText, idSchema } from "@/app/_lib/form";
import { safeBack, withQuery } from "@/app/_lib/search";
import { requireAdminActor } from "@/modules/identity";
import {
  cancelChallengeAs,
  challengeInputSchema,
  createChallengeAs,
  duplicateChallengeAs,
  hasGrantedRewards,
  publishChallengeAs,
  updateChallengeAs,
} from "@/modules/participation";
import { bogotaInputToUtc } from "@/shared/lib/dates";
import { LOCAL_INPUT } from "@/shared/lib/dates-pure";

// Acciones del editor de retos (ADR-067): solo ADMIN. Cancelar un reto con premios entregados exige
// step-up (T-2515).

const LIST = "/admin/gamificacion/retos";

/** Un `datetime-local` se escribe en hora de Colombia; el servidor corre en UTC. */
function bogotaInstant(formData: FormData, name: string): Date | string {
  const value = formText(formData, name);
  return LOCAL_INPUT.test(value) ? bogotaInputToUtc(value) : value;
}

/** Las preguntas llegan como JSON; si faltan o vienen dañadas, el esquema recibe la lista vacía. */
function parseQuestions(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function parseChallenge(formData: FormData) {
  return challengeInputSchema.safeParse({
    kind: formText(formData, "kind"),
    title: formText(formData, "title"),
    description: formText(formData, "description"),
    audience: formText(formData, "audience") || "ALL",
    audienceCommitteeIds: formData.getAll("audienceCommitteeIds"),
    opensAt: bogotaInstant(formData, "opensAt"),
    closesAt: bogotaInstant(formData, "closesAt"),
    basePoints: formText(formData, "basePoints"),
    passPercent: formText(formData, "passPercent"),
    occasionId: formText(formData, "occasionId"),
    questions: parseQuestions(formText(formData, "questionsJson")),
  });
}

/** El reto que se cambia y la pantalla a la que se vuelve. */
function challengeTarget(formData: FormData) {
  const id = idSchema.parse(formData.get("id"));
  const back = safeBack(formText(formData, "back"), "/admin", `${LIST}/${id}`);
  return { id, back };
}

export async function saveChallengeAction(formData: FormData): Promise<void> {
  const id = formText(formData, "id");
  const back = safeBack(formText(formData, "back"), "/admin", id ? `${LIST}/${id}` : LIST);
  const actor = await requireAdminContext(back);
  const input = validInput(back, parseChallenge(formData), firstIssue);
  const destination = await attempt(back, async () => {
    if (id) {
      await updateChallengeAs(actor, id, input);
      return back;
    }
    const created = await createChallengeAs(actor, input);
    return `${LIST}/${created.id}`;
  });
  revalidatePath(LIST);
  redirect(withQuery(destination, { guardado: "1" }));
}

export async function publishChallengeAction(formData: FormData): Promise<void> {
  const { id, back } = challengeTarget(formData);
  const actor = await requireAdminContext(withQuery(back, { accion: "publicar" }));
  await attempt(back, () => publishChallengeAs(actor, id));
  revalidatePath(LIST);
  redirect(withQuery(back, { guardado: "1" }));
}

export async function cancelChallengeAction(formData: FormData): Promise<void> {
  const { id, back } = challengeTarget(formData);
  const panel = withQuery(back, { accion: "cancelar" });
  const actor = await requireAdminActor(panel);
  const reason = formText(formData, "reason");
  if (await hasGrantedRewards(id)) requireStepUp(actor, panel);
  await attempt(panel, async () => cancelChallengeAs(await actorContext(actor), id, reason));
  revalidatePath(LIST);
  redirect(withQuery(back, { guardado: "1" }));
}

export async function duplicateChallengeAction(formData: FormData): Promise<void> {
  const { id, back } = challengeTarget(formData);
  const actor = await requireAdminContext(back);
  const created = await attempt(back, () => duplicateChallengeAs(actor, id));
  revalidatePath(LIST);
  redirect(`${LIST}/${created.id}?guardado=1`);
}
