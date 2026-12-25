"use server";

import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { sessionActorContext } from "@/app/_lib/actor";
import { formChecked, formText } from "@/app/_lib/form";
import { createCompetitionAs } from "@/modules/competition";
import { requireAdminActor } from "@/modules/identity";
import { t } from "@/shared/copy";

// Crear una competencia es de ADMIN (ADR-089); el dominio lo vuelve a exigir.
export async function createCompetitionAction(form: FormData): Promise<void> {
  const actor = await requireAdminActor("/admin/the-games");
  const { id } = await attempt(
    "/admin/the-games",
    async () =>
      createCompetitionAs(await sessionActorContext(actor), {
        editionId: formText(form, "editionId"),
        slug: formText(form, "slug"),
        name: formText(form, "name"),
        isRehearsal: formChecked(form, "isRehearsal"),
      }),
    t("T-260"),
  );
  redirect(`/admin/the-games/${id}`);
}
