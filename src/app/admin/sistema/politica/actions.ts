"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { formRaw } from "@/app/_lib/form";
import { findPublicPage } from "@/modules/content";
import { requireAdminActor } from "@/modules/identity";
import {
  isPrivacyPolicyReady,
  privacyPolicyVersionSchema,
  setPrivacyPolicyVersionAs,
} from "@/modules/system";
import type { FormState } from "@/shared/admin-kit";
import { t } from "@/shared/copy";

const PATH = "/admin/sistema/politica";

/** Publicar y habilitar son pasos separados; la comprobación entre módulos vive en la app. */
export async function savePrivacyPolicyVersionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const actor = await requireAdminActor(PATH);
  requireStepUp(actor, PATH);

  const values = { version: formRaw(formData, "version") };
  const parsed = privacyPolicyVersionSchema.safeParse(values.version);
  if (!parsed.success) {
    return { ok: false, message: t("T-260"), errors: { version: t("T-1188") }, values };
  }
  if (isPrivacyPolicyReady(parsed.data)) {
    // findPublicPage excluye la audiencia MEMBERS y comparte la lectura solo dentro del request.
    const policy = await findPublicPage("privacidad");
    if (!policy || policy.status !== "PUBLISHED" || !policy.body.trim()) {
      return { ok: false, message: t("T-1187"), errors: {}, values };
    }
  }
  await setPrivacyPolicyVersionAs(await actorContext(actor), parsed.data);
  revalidatePath(PATH);
  revalidatePath("/app/ajustes");
  revalidatePath("/admin/personas/importar");
  redirect(`${PATH}?guardado=1`);
}
