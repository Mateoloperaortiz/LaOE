"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, validInput } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formChecked, formRaw, idSchema } from "@/app/_lib/form";
import { requireAdminActor } from "@/modules/identity";
import { adjustRequirementAs, recomputeCommitteeAssembly } from "@/modules/participation";

// Ajuste individual del requisito de asambleas (ADR-024, ADR-035): ADMIN con motivo.

const adjustSchema = z.object({
  termId: idSchema,
  personId: idSchema,
  requiredOrdinary: z.coerce.number().int().min(0).max(10),
  requiresBoardElection: z.boolean(),
  requiresRunoff: z.boolean(),
  reason: z.string().trim().max(500),
});

function termHref(termId: string): string {
  return `/admin/asambleas?termId=${encodeURIComponent(termId)}`;
}

export async function adjustRequirementAction(formData: FormData): Promise<void> {
  const back = termHref(formRaw(formData, "termId"));
  const actor = await requireAdminContext(back);
  const input = validInput(
    back,
    adjustSchema.safeParse({
      termId: formData.get("termId"),
      personId: formData.get("personId"),
      requiredOrdinary: formData.get("requiredOrdinary"),
      requiresBoardElection: formChecked(formData, "requiresBoardElection"),
      requiresRunoff: formChecked(formData, "requiresRunoff"),
      reason: formData.get("reason"),
    }),
    "T-260",
  );
  await attempt(`${back}&accion=ajustar&personId=${input.personId}`, () =>
    adjustRequirementAs(actor, input),
  );
  revalidatePath("/admin/asambleas");
  redirect(`${back}&guardado=${input.personId}`);
}

// Representación por comité (ADR-060): dato derivado; ADMIN puede recalcularlo a pedido.
const recomputeSchema = z.object({
  occasionId: idSchema,
  termId: idSchema,
});

export async function recomputeRepresentationAction(formData: FormData): Promise<void> {
  const parsed = recomputeSchema.safeParse({
    occasionId: formData.get("occasionId"),
    termId: formData.get("termId"),
  });
  const back = termHref(parsed.data?.termId ?? "");
  await requireAdminActor(back);
  const { occasionId } = validInput(back, parsed, "T-260");
  await recomputeCommitteeAssembly(occasionId);
  revalidatePath("/admin/asambleas");
  redirect(back);
}
