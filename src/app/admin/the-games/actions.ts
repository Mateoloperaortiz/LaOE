"use server";

import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";
import { formChecked, formText } from "@/app/_lib/form";
import { createCompetitionAs } from "@/modules/competition";
import { requireAdminActor } from "@/modules/identity";
import { t } from "@/shared/copy";
import { clientIp } from "@/shared/lib/request";

// Crear una competencia es de ADMIN (ADR-089); el dominio lo vuelve a exigir.
export async function createCompetitionAction(form: FormData): Promise<void> {
  const actor = await requireAdminActor("/admin/the-games");
  let target = "/admin/the-games";
  try {
    const { id } = await createCompetitionAs(
      { personId: actor.personId, isAdmin: actor.isAdmin, ip: await clientIp() },
      {
        editionId: formText(form, "editionId"),
        slug: formText(form, "slug"),
        name: formText(form, "name"),
        isRehearsal: formChecked(form, "isRehearsal"),
      },
    );
    target = `/admin/the-games/${id}`;
  } catch (error) {
    target = `/admin/the-games?${new URLSearchParams({ error: rejectionMessage(error, t("T-260")) })}`;
  }
  redirect(target);
}
