"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { reject } from "@/app/_lib/action";
import { requireActorContext } from "@/app/_lib/actor";
import { safeBack } from "@/app/_lib/search";
import { markSeenAs, setFeaturedAs } from "@/modules/participation";
import { DomainError } from "@/shared/lib/errors";

const COLLECTION = "/app/gh-points/coleccion";

// Destacar o soltar una insignia del directorio y marcar vistas las del diálogo (ADR-067).

const featuredSchema = z.object({
  achievementId: z.string().trim().min(1).max(80),
  featured: z.enum(["1", "0"]),
  back: z.string().trim().max(300).default(COLLECTION),
});

export async function setFeaturedAction(formData: FormData): Promise<void> {
  const parsed = featuredSchema.safeParse({
    achievementId: formData.get("achievementId") ?? "",
    featured: formData.get("featured") ?? "",
    back: formData.get("back") ?? "",
  });
  const back = safeBack(parsed.data?.back, COLLECTION, COLLECTION);
  const actor = await requireActorContext(COLLECTION);
  if (!parsed.success) {
    redirect(back);
  }
  try {
    await setFeaturedAs(actor, {
      achievementId: parsed.data.achievementId,
      featured: parsed.data.featured === "1",
    });
  } catch (error) {
    if (error instanceof DomainError) reject(back, "destacadas");
    throw error;
  }
  revalidatePath(COLLECTION);
  revalidatePath("/app/personas");
  redirect(back);
}

const seenSchema = z.array(z.string().trim().min(1).max(80)).max(20);

export async function markSeenAction(achievementIds: string[]): Promise<void> {
  const parsed = seenSchema.safeParse(achievementIds);
  if (!parsed.success) {
    return;
  }
  const actor = await requireActorContext(COLLECTION);
  await markSeenAs(actor, parsed.data);
  revalidatePath(COLLECTION);
  revalidatePath("/app/gh-points");
}
