"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOperator } from "@/app/_authz/occasion";
import { attempt } from "@/app/_lib/action";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { formChecked, formLines, formText, idSchema } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  CHECK_IN_STATUSES,
  cancelOccasionAs,
  canOpenOccasion,
  closeOccasionAs,
  createPollAs,
  decideCheckInAs,
  decideManyAs,
  hostCheckInAs,
  listCheckIns,
  openOccasionAs,
  pollOccasionId,
  rotateSecretAs,
  setPollStatusAs,
  setRotatingCodeAs,
} from "@/modules/participation";
import { getPeopleByIds, personNameOf } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { recordHostScan } from "./scan";

// Acciones de la consola y del modo anfitrión (ADR-035): viven en src/app porque componen identity
// (actor, permisos, step-up, carnet) y participation. Aprobar, rechazar, anular y cancelar son de
// ADMIN; abrir (solo sin puntos), cerrar, registrar y el código rotativo también del líder.

/** La pantalla a la que se vuelve: la consola, o el modo anfitrión si el formulario salió de allá. */
function screenOf(id: string, back = ""): string {
  return back === "anfitrion" ? `/admin/ocasiones/${id}/anfitrion` : `/admin/ocasiones/${id}`;
}

async function operator(id: string, screen: string) {
  const found = await requireOperator(id, screen);
  if (!found) {
    redirect("/admin/ocasiones");
  }
  return { ...found, context: await actorContext(found.actor) };
}

/** Lo que es solo de ADMIN: el líder que opera la ocasión sale a su inicio. */
async function adminOperator(id: string, screen: string) {
  const found = await operator(id, screen);
  if (!found.actor.isAdmin) {
    redirect("/app");
  }
  return found;
}

/** Corre el comando y vuelve a la pantalla con `done`; un DomainError vuelve a `failedAt`. */
async function run(
  screen: string,
  command: () => Promise<unknown>,
  { failedAt = screen, done = {} }: { failedAt?: string; done?: Record<string, string> } = {},
): Promise<never> {
  await attempt(failedAt, command);
  revalidatePath(screen);
  redirect(withQuery(screen, { guardado: "1", ...done }));
}

export async function lifecycleAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const op = formText(formData, "op");
  const screen = screenOf(id);
  const { actor, occasion, context } = await operator(id, screen);
  await run(screen, async () => {
    if (op === "open") {
      // La comprobación previa conserva el orden de las respuestas de la pantalla; la que protege
      // la regla es la del comando, con la fila tomada (ADR-122).
      if (!canOpenOccasion(actor, occasion)) {
        throw new DomainError(t("T-653"));
      }
      await openOccasionAs(context, id, { isAdmin: actor.isAdmin });
    } else if (op === "close") {
      await closeOccasionAs(context, id);
    }
  });
}

export async function cancelAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const screen = screenOf(id);
  const { actor, occasion, context } = await adminOperator(id, screen);
  const failedAt = withQuery(screen, { accion: "cancelar" });
  if (occasion.points > 0 && occasion.approvedCount > 0) requireStepUp(actor, failedAt);
  await run(screen, () => cancelOccasionAs(context, id, formText(formData, "reason")), {
    failedAt,
  });
}

const decisionSchema = z.enum(["APPROVE", "REJECT", "CANCEL"]);
// El estado que mostraba la fila: el comando rechaza la decisión si ya no es ese (ADR-116).
const seenStatusSchema = z.enum(CHECK_IN_STATUSES);

export async function decideAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const checkInId = idSchema.parse(formData.get("checkInId"));
  const decision = decisionSchema.parse(formData.get("decision"));
  const seenStatus = seenStatusSchema.parse(formData.get("seen"));
  // Desde el modo anfitrión (ADR-168) la decisión vuelve allá; por defecto, a la consola.
  const screen = screenOf(id, formText(formData, "back"));
  const { context } = await adminOperator(id, screen);
  await run(
    screen,
    () =>
      decideCheckInAs(context, {
        occasionId: id,
        checkInId,
        decision,
        reason: formText(formData, "reason") || null,
        seenStatus,
      }),
    decision === "CANCEL"
      ? { failedAt: withQuery(screen, { accion: "anular", checkIn: checkInId }) }
      : {},
  );
}

export async function approveAllAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const screen = screenOf(id);
  const { context } = await adminOperator(id, screen);
  await run(screen, async () => {
    const pending = await listCheckIns(id, ["PENDING"]);
    await decideManyAs(
      context,
      id,
      pending.map((item) => item.id),
      "APPROVE",
    );
  });
}

const attendanceChoiceSchema = z.enum(["FULL", "FIRST", "SECOND"]);

export async function registerAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const personId = idSchema.parse(formData.get("personId"));
  const screen = screenOf(id, formText(formData, "back"));
  const attendanceChoice = attendanceChoiceSchema.parse(
    formText(formData, "attendanceChoice") || "FULL",
  );
  const { actor, context } = await operator(id, screen);
  const people = await getPeopleByIds([personId]);
  const personName = personNameOf(people, personId);
  await run(
    screen,
    () =>
      hostCheckInAs(context, {
        occasionId: id,
        personId,
        personName,
        source: actor.isAdmin ? "ADMIN" : "HOST",
        attendanceExtent: attendanceChoice === "FULL" ? "FULL" : "PARTIAL",
        attendanceList: attendanceChoice === "FULL" ? null : attendanceChoice,
      }),
    { done: { nombre: personName } },
  );
}

export async function rotatingAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const op = formText(formData, "op");
  const screen = screenOf(id);
  const { context } = await operator(id, screen);
  await run(screen, async () => {
    if (op === "enable" || op === "disable") {
      await setRotatingCodeAs(context, id, op === "enable");
    } else if (op === "rotate") {
      await rotateSecretAs(context, id);
    }
  });
}

/** El lector del carnet (client component) llama a esta acción con el token y recibe el resultado. */
export async function scanAction(
  occasionId: string,
  token: string,
): Promise<{ ok: boolean; message: string }> {
  const id = idSchema.parse(occasionId);
  const screen = screenOf(id, "anfitrion");
  const { actor } = await operator(id, screen);
  const result = await recordHostScan(actor, id, token);
  if (result.ok) revalidatePath(screen);
  return result;
}

// El modo asamblea (ADR-180): quien opera la asamblea crea, abre y cierra sus consultas.
export async function createPollAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const screen = screenOf(id);
  const { context } = await operator(id, screen);
  await run(
    screen,
    () =>
      createPollAs(context, {
        occasionId: id,
        question: formText(formData, "question"),
        options: formLines(formData, "options"),
        secret: formChecked(formData, "secret"),
      }),
    { done: { consultas: "1" } },
  );
}

export async function pollStatusAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("occasionId"));
  const pollId = idSchema.parse(formData.get("pollId"));
  const to = z.enum(["OPEN", "CLOSED"]).parse(formData.get("to"));
  const screen = screenOf(id);
  const { context } = await operator(id, screen);
  if ((await pollOccasionId(pollId)) !== id) redirect(screen);
  await run(screen, () => setPollStatusAs(context, pollId, to), { done: { consultas: "1" } });
}
