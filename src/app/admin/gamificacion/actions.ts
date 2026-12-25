"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, validInput } from "@/app/_lib/action";
import { actorContext, requireAdminContext, requireStepUp } from "@/app/_lib/actor";
import { withQuery } from "@/app/_lib/search";
import { requireAdminActor } from "@/modules/identity";
import { resumeReconciliationAs, startReconciliationAs } from "@/modules/participation";

// Conciliación histórica (ADR-067): Simular no escribe; Aplicar escribe logros históricos y por eso
// exige step-up — como el cierre de puntos, la confirmación vive en la página con `accion=aplicar`
// y acá se vuelve a verificar.

const BACK = "/admin/gamificacion";

const modeSchema = z.enum(["DRY_RUN", "APPLY"]);

export async function startReconciliationAction(formData: FormData): Promise<void> {
  const actor = await requireAdminActor(BACK);
  const mode = validInput(BACK, modeSchema.safeParse(formData.get("mode")), "T-260");
  if (mode === "APPLY") {
    requireStepUp(actor, withQuery(BACK, { accion: "aplicar" }));
  }
  await attempt(BACK, async () => startReconciliationAs(await actorContext(actor), mode));
  revalidatePath(BACK);
  redirect(BACK);
}

export async function resumeReconciliationAction(formData: FormData): Promise<void> {
  const actor = await requireAdminContext(BACK);
  const runId = validInput(
    BACK,
    z.string().trim().min(1).max(80).safeParse(formData.get("runId")),
    "T-260",
  );
  await attempt(BACK, () => resumeReconciliationAs(actor, runId));
  revalidatePath(BACK);
  redirect(BACK);
}
