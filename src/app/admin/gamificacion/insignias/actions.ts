"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, reject, validInput } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { createSpecialBadgeAs, grantBoosterAs, revokeBoosterAs } from "@/modules/participation";

// Insignias (ADR-067): alta de ediciones especiales y otorgamiento/retiro manual de boosters — todo
// con motivo obligatorio y solo ADMIN.

const BACK = "/admin/gamificacion/insignias";

const grantSchema = z.object({
  personId: z.string().trim().min(1).max(80),
  termId: z.string().trim().min(1).max(80),
  kind: z.enum(["PLUS_50", "PLUS_100"]),
  reason: z.string().trim().max(300),
});

const revokeSchema = z.object({
  boosterId: z.string().trim().min(1).max(80),
  termId: z.string().trim().max(80).default(""),
  reason: z.string().trim().max(300),
});

const specialSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).default(""),
  vinculo: z.enum(["ocasion", "reto"]),
  occasionId: z.string().trim().max(80).default(""),
  challengeId: z.string().trim().max(80).default(""),
});

function termBack(formData: FormData): string {
  return `${BACK}?termId=${encodeURIComponent(formText(formData, "termId"))}`;
}

export async function createSpecialBadgeAction(formData: FormData): Promise<void> {
  const actor = await requireAdminContext(BACK);
  const { vinculo, occasionId, challengeId, ...rest } = validInput(
    BACK,
    specialSchema.safeParse({
      name: formData.get("name"),
      description: formData.get("description") ?? "",
      vinculo: formData.get("vinculo"),
      occasionId: formData.get("occasionId") ?? "",
      challengeId: formData.get("challengeId") ?? "",
    }),
    "T-260",
  );
  const input = {
    ...rest,
    specialOccasionId: vinculo === "ocasion" ? occasionId || null : null,
    specialChallengeId: vinculo === "reto" ? challengeId || null : null,
  };
  if (!input.specialOccasionId && !input.specialChallengeId) {
    reject(BACK, "T-260");
  }
  await attempt(BACK, () => createSpecialBadgeAs(actor, input));
  revalidatePath(BACK);
  redirect(withQuery(BACK, { guardado: "1" }));
}

export async function grantBoosterAction(formData: FormData): Promise<void> {
  const back = termBack(formData);
  const actor = await requireAdminContext(back);
  const input = validInput(
    back,
    grantSchema.safeParse({
      personId: formData.get("personId"),
      termId: formData.get("termId"),
      kind: formData.get("kind"),
      reason: formData.get("reason"),
    }),
    "T-260",
  );
  await attempt(back, () => grantBoosterAs(actor, input));
  revalidatePath(BACK);
  redirect(withQuery(back, { otorgado: "1" }));
}

export async function revokeBoosterAction(formData: FormData): Promise<void> {
  const back = termBack(formData);
  const actor = await requireAdminContext(back);
  const input = validInput(
    back,
    revokeSchema.safeParse({
      boosterId: formData.get("boosterId"),
      termId: formData.get("termId"),
      reason: formData.get("reason"),
    }),
    "T-260",
  );
  await attempt(back, () =>
    revokeBoosterAs(actor, {
      boosterId: input.boosterId,
      reason: input.reason,
    }),
  );
  revalidatePath(BACK);
  redirect(withQuery(back, { retirado: "1" }));
}
