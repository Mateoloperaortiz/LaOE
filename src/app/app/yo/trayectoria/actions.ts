"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { boundedIdSchema } from "@/app/_lib/form";
import { publishCredentialAs, revokeCredentialAs } from "@/modules/crm";
import { requireSignedIn } from "@/modules/identity";

// Publicar y dejar de publicar un elemento de la trayectoria (ADR-171): solo lo propio; el título
// lo arma la casa a partir del registro, nunca lo que mande el formulario.

const BACK = "/app/yo/trayectoria";
const kindSchema = z.enum(["COMMITTEE", "RECOGNITION"]);

export async function publishAction(formData: FormData): Promise<void> {
  const actor = await actorContext(await requireSignedIn(BACK));
  const kind = kindSchema.parse(formData.get("kind"));
  const sourceId = boundedIdSchema.parse(formData.get("sourceId"));
  await attempt(BACK, () => publishCredentialAs(actor, { kind, sourceId }));
  revalidatePath(BACK);
  redirect(BACK);
}

export async function revokeAction(formData: FormData): Promise<void> {
  const actor = await actorContext(await requireSignedIn(BACK));
  const publicId = boundedIdSchema.parse(formData.get("publicId"));
  await attempt(BACK, () => revokeCredentialAs(actor, publicId));
  revalidatePath(BACK);
  redirect(BACK);
}
