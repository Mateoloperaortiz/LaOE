"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { safeBack, withQuery } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { type BoosterTarget, setBoosterTargetAs } from "@/modules/participation";

// Apuntar o soltar un booster (ADR-067): la acción traduce el objetivo del formulario
// ("challenge:<id>" / "occasion:<id>" / vacío para soltar) y vuelve a la página de origen.

const inputSchema = z.object({
  boosterId: z.string().trim().max(80).default(""),
  currentBoosterId: z.string().trim().max(80).default(""),
  target: z.string().trim().max(120).default(""),
  op: z.string().trim().max(20).default(""),
  back: z.string().trim().max(300).default(""),
});

type Change = { boosterId: string; target: BoosterTarget | null };

/** El cambio que pide el formulario, o `null` si el objetivo no se entiende. */
function requestedChange(input: z.infer<typeof inputSchema>): Change | null {
  const { boosterId, currentBoosterId, target } = input;
  if (input.op === "quitar") return { boosterId: currentBoosterId || boosterId, target: null };
  // «Sin booster» en el selector suelta el que estaba apuntado, si había.
  if (target === "") return { boosterId: boosterId || currentBoosterId, target: null };
  if (target.startsWith("challenge:")) {
    return { boosterId, target: { challengeId: target.slice("challenge:".length) } };
  }
  if (target.startsWith("occasion:")) {
    return { boosterId, target: { occasionId: target.slice("occasion:".length) } };
  }
  return null;
}

export async function setBoosterTargetAction(formData: FormData): Promise<void> {
  const parsed = inputSchema.safeParse({
    boosterId: formData.get("boosterId") ?? "",
    currentBoosterId: formData.get("currentBoosterId") ?? "",
    target: formData.get("target") ?? "",
    op: formData.get("op") ?? "",
    back: formData.get("back") ?? "",
  });
  const fallback = "/app/gh-points/boosters";
  if (!parsed.success) {
    redirect(fallback);
  }
  const back = safeBack(parsed.data.back, "/app", fallback);
  const actor = await requireActor(back);
  const change = requestedChange(parsed.data);
  if (!change?.boosterId) {
    redirect(back);
  }
  try {
    await setBoosterTargetAs(await actorContext(actor), change);
  } catch (error) {
    redirect(withQuery(back, { error: rejectionMessage(error), booster: change.boosterId }));
  }
  revalidatePath("/app/gh-points");
  revalidatePath("/app/gh-points/boosters");
  revalidatePath("/app/gh-points/retos");
  redirect(withQuery(back, { guardado: change.boosterId }));
}
