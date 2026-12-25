"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
import {
  closeTermPermanenceAs,
  confirmAllProposedAs,
  confirmDecisionsAs,
  decisionInputSchema,
} from "@/modules/permanence";
import { redirectRejected, redirectWithError } from "../_lib/rejected";

// Cierre de permanencia (ADR-036): confirmar por persona, confirmar en bloque y aplicar; las dos
// últimas con step-up. Solo ADMIN.

const idSchema = z.string().regex(/^[a-z0-9-]+$/);

function baseFor(termId: string, filtro: string): string {
  return `/admin/permanencia/cierre?termId=${termId}${filtro ? `&filtro=${filtro}` : ""}`;
}

/** ADMIN con el paso reciente; si le falta, lo pide y vuelve con el panel `accion` abierto. */
async function requireRecentStepUp(
  back: string,
  accion: "bloque" | "aplicar",
): Promise<CommandActor> {
  const actor = await requireAdminActor(back);
  if (!hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(`${back}&accion=${accion}`)}`);
  }
  return actorContext(actor);
}

/** Confirmar la propuesta tal cual o con cambios: el formulario trae la decisión por comité y la de la persona. */
export async function confirmAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const filtro = String(formData.get("filtro") ?? "");
  const back = baseFor(termId, filtro);
  const actor = await requireAdminActor(back);
  const personId = idSchema.parse(formData.get("personId"));
  const committees: Array<{ committeeId: string; decision: string }> = [];
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("comite:") && typeof value === "string") {
      committees.push({ committeeId: key.slice("comite:".length), decision: value });
    }
  }
  const parsed = decisionInputSchema.safeParse({
    personId,
    person: formData.get("persona"),
    committees,
    reason: formData.get("reason") ?? "",
  });
  const panel = formData.get("cambiar") === "1" ? `&persona=${personId}` : "";
  if (!parsed.success) {
    redirectWithError(`${back}${panel}`, parsed.error.issues[0]?.message ?? "");
  }
  try {
    await confirmDecisionsAs(await actorContext(actor), termId, parsed.data);
  } catch (error) {
    redirectRejected(`${back}${panel}`, error);
  }
  revalidatePath("/admin/permanencia/cierre");
  redirect(`${back}&guardado=1`);
}

export async function confirmAllAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const back = baseFor(termId, "");
  const actor = await requireRecentStepUp(back, "bloque");
  let count = 0;
  try {
    count = await confirmAllProposedAs(actor, termId);
  } catch (error) {
    redirectRejected(back, error);
  }
  revalidatePath("/admin/permanencia/cierre");
  redirect(`${back}&bloque=${count}`);
}

export async function applyAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const back = baseFor(termId, "");
  const actor = await requireRecentStepUp(back, "aplicar");
  try {
    await closeTermPermanenceAs(actor, termId);
  } catch (error) {
    redirectRejected(back, error);
  }
  revalidatePath("/admin/permanencia/cierre");
  revalidatePath("/admin/cierre");
  redirect(`${back}&aplicado=1`);
}
