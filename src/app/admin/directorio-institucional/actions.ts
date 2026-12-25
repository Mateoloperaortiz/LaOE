"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import type { CommandActor } from "@/app/_lib/actor";
import { requireAreaContext } from "@/app/_lib/area-actor";
import { formChecked, formRecordId, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { addUnitContactAs, createUnitAs, saveDirectoryEntryAs } from "@/modules/crm";
import { t } from "@/shared/copy";

// El directorio institucional (ADR-197): el dominio comprueba que quien edita sea la Presidencia;
// la acción lee el formulario y vuelve con lo que pasó.

const PAGE = "/admin/directorio-institucional";

async function run(work: (actor: CommandActor) => Promise<unknown>) {
  const actor = await requireAreaContext(PAGE);
  await attempt(PAGE, () => work(actor), t("T-260"));
  revalidatePath(PAGE);
  revalidatePath("/app/directorio-institucional");
  redirect(withQuery(PAGE, { guardado: "1" }));
}

export async function createUnitAction(formData: FormData): Promise<void> {
  await run((actor) => createUnitAs(actor, { name: formText(formData, "name") }));
}

export async function addUnitContactAction(formData: FormData): Promise<void> {
  const organizationId = formRecordId(formData, "organizationId", PAGE);
  await run((actor) =>
    addUnitContactAs(actor, organizationId, {
      firstName: formText(formData, "firstName"),
      lastName: formText(formData, "lastName"),
      email: formText(formData, "email"),
      role: formText(formData, "role"),
    }),
  );
}

export async function saveDirectoryEntryAction(formData: FormData): Promise<void> {
  const contactId = formRecordId(formData, "contactId", PAGE);
  await run((actor) =>
    saveDirectoryEntryAs(actor, contactId, {
      functions: formText(formData, "functions"),
      handles: formText(formData, "handles"),
      published: formChecked(formData, "published"),
      photoAuthorized: formChecked(formData, "photoAuthorized"),
      photoAssetId: formText(formData, "photoAssetId") || null,
    }),
  );
}
