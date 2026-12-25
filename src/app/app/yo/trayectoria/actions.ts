"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { publishCredentialAs, revokeCredentialAs } from "@/modules/crm";
import { requireSignedIn } from "@/modules/identity";

// Publicar y dejar de publicar un elemento de la trayectoria (ADR-171): solo lo propio; el título
// lo arma la casa a partir del registro, nunca lo que mande el formulario.

const BACK = "/app/yo/trayectoria";
const kindSchema = z.enum(["COMMITTEE", "RECOGNITION"]);
const idSchema = z.string().min(1).max(64);

export async function publishAction(formData: FormData): Promise<void> {
  const actor = await requireSignedIn(BACK);
  const kind = kindSchema.parse(formData.get("kind"));
  const sourceId = idSchema.parse(formData.get("sourceId"));
  await attempt(BACK, async () =>
    publishCredentialAs(await actorContext(actor), { kind, sourceId }),
  );
  revalidatePath(BACK);
  redirect(BACK);
}

export async function revokeAction(formData: FormData): Promise<void> {
  const actor = await requireSignedIn(BACK);
  const publicId = idSchema.parse(formData.get("publicId"));
  await attempt(BACK, async () => revokeCredentialAs(await actorContext(actor), publicId));
  revalidatePath(BACK);
  redirect(BACK);
}
