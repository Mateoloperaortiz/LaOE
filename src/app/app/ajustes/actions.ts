"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { cuidSchema, formChecked, formRaw } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { removeSubscriptionAs, updatePreferencesAs } from "@/modules/comms";
import {
  findPasswordHash,
  requireSignedIn,
  rotateCalendarTokenAs,
  setOwnPassword,
} from "@/modules/identity";
import {
  getPersonRecord,
  ownContactSchema,
  recordConsentAs,
  requestDeletionAs,
  revokeConsentAs,
  setOwnPhotoAs,
  setSocialVisibleAs,
  updateOwnContactAs,
} from "@/modules/people";
import { PrivacyPolicyPendingError } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { clientIp } from "@/shared/lib/request";

// Acciones de Ajustes (ADR-034): la persona sobre sus propios datos. Cada una vuelve a su sección
// con `guardado=<sección>` o con el error del dominio.

const requireOwnActor = () => requireSignedIn("/app/ajustes");

function returnToSection(section: string, extra: Record<string, string> = {}): never {
  redirect(withQuery(`/app/ajustes#${section}`, extra));
}

export type ContactState = {
  status: "idle" | "done" | "error";
  message?: string;
  errors: { phone?: string; personalEmail?: string; cardUid?: string };
  values?: { phone: string; personalEmail: string; cardUid: string };
};

export async function updateContactAction(
  _previous: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const actor = await requireOwnActor();
  const parsed = ownContactSchema.safeParse({
    cardUid: formRaw(formData, "cardUid"),
    phone: formRaw(formData, "phone"),
    personalEmail: formRaw(formData, "personalEmail"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: t("T-1632"),
      errors: Object.fromEntries(
        parsed.error.issues.map((issue) => [
          String(issue.path[0]),
          t(issue.path[0] === "cardUid" ? "T-4102" : "T-1631"),
        ]),
      ),
    };
  }
  try {
    await updateOwnContactAs(await actorContext(actor), parsed.data);
  } catch (error) {
    if (error instanceof DomainError) {
      return {
        status: "error",
        message: error.message,
        errors: error.field ? { [error.field]: error.message } : {},
      };
    }
    throw error;
  }
  // El carnet también quita el pendiente de «Hoy».
  revalidatePath("/app", "layout");
  const who = await getPersonRecord(actor.personId);
  return {
    status: "done",
    errors: {},
    values: {
      phone: who?.phone ?? "",
      personalEmail: who?.personalEmail ?? "",
      cardUid: who?.cardUid ?? "",
    },
  };
}

/** La llama el subidor de la foto tras confirmar el medio (o con null para quitarla). */
export async function setPhotoAction(
  assetId: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOwnActor();
  const parsed = cuidSchema.nullable().safeParse(assetId);
  if (!parsed.success) {
    return { ok: false };
  }
  try {
    await setOwnPhotoAs(await actorContext(actor), parsed.data);
  } catch (error) {
    return { ok: false, error: rejectionMessage(error) };
  }
  revalidatePath("/app/ajustes");
  return { ok: true };
}

const consentSchema = z.object({
  purpose: z.enum(["COMMUNICATIONS", "DIRECTORY_PHOTO", "MEMORIAL"]),
  intent: z.enum(["grant", "revoke"]),
});

export async function consentAction(formData: FormData): Promise<void> {
  const actor = await requireOwnActor();
  const parsed = consentSchema.safeParse({
    purpose: formRaw(formData, "purpose"),
    intent: formRaw(formData, "intent"),
  });
  if (!parsed.success) {
    returnToSection("consentimientos");
  }
  if (parsed.data.intent === "grant") {
    try {
      await recordConsentAs(await actorContext(actor), actor.personId, parsed.data.purpose, "SELF");
    } catch (error) {
      if (error instanceof PrivacyPolicyPendingError) {
        returnToSection("consentimientos", { error: "policy-pending" });
      }
      throw error;
    }
  } else {
    await revokeConsentAs(await actorContext(actor), actor.personId, parsed.data.purpose);
  }
  revalidatePath("/app/ajustes");
  returnToSection("consentimientos", { guardado: "consentimientos" });
}

export async function requestDeletionAction(): Promise<void> {
  const actor = await requireOwnActor();
  await requestDeletionAs(await actorContext(actor));
  revalidatePath("/app/ajustes");
  returnToSection("privacidad", { guardado: "privacidad" });
}

// Notificaciones (ADR-038, ADR-074, ADR-131): preferencias y quitar un dispositivo.

export type PreferencesState = { status: "idle" | "done" | "error"; message?: string };

export async function updatePreferencesAction(
  _previous: PreferencesState,
  formData: FormData,
): Promise<PreferencesState> {
  const actor = await requireOwnActor();
  await updatePreferencesAs(await actorContext(actor), {
    pushAnnouncements: formChecked(formData, "pushAnnouncements"),
    pushPoints: formChecked(formData, "pushPoints"),
    pushReminders: formChecked(formData, "pushReminders"),
    pushWordle: formChecked(formData, "pushWordle"),
    pushGamerStreak: formChecked(formData, "pushGamerStreak"),
    emailCampaigns: formChecked(formData, "emailCampaigns"),
  });
  revalidatePath("/app/ajustes");
  return { status: "done" };
}

export async function removeDeviceAction(formData: FormData): Promise<void> {
  const actor = await requireOwnActor();
  const parsed = cuidSchema.safeParse(formRaw(formData, "id"));
  if (parsed.success) {
    await removeSubscriptionAs(await actorContext(actor), { id: parsed.data });
  }
  revalidatePath("/app/ajustes");
  revalidatePath("/app");
  returnToSection("notificaciones", { guardado: "dispositivo" });
}

// Calendario personal: regenerar el token invalida el enlace anterior.

export async function rotateCalendarAction(): Promise<void> {
  const actor = await requireOwnActor();
  await rotateCalendarTokenAs(await actorContext(actor));
  revalidatePath("/app/ajustes");
  returnToSection("calendario", { guardado: "calendario" });
}

export type PasswordState = {
  status: "idle" | "done" | "error";
  message?: string;
  closed?: number;
};

/**
 * Crear o cambiar la contraseña propia (ADR-051). Quien todavía no tiene una llega con step-up en
 * lugar de la contraseña actual: ese es el camino de arranque de quien entró por código.
 */
export async function changePasswordAction(
  _previous: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  const actor = await requireOwnActor();
  const hasPassword = (await findPasswordHash(actor.personId)) !== null;
  if (!hasPassword) {
    requireStepUp(actor, "/app/ajustes");
  }
  const current = formRaw(formData, "current");
  const password = formRaw(formData, "password");
  const confirmation = formRaw(formData, "confirmation");
  if (password !== confirmation) {
    return { status: "error", message: t("T-2109") };
  }
  const who = await getPersonRecord(actor.personId);
  const result = await setOwnPassword({
    personId: actor.personId,
    email: actor.email,
    names: [who?.firstName ?? "", who?.lastName ?? ""],
    current,
    password,
    keepSessionId: actor.sessionId,
    ip: await clientIp(),
  });
  if (!result.ok) {
    if (result.reason === "LOCKED") {
      return { status: "error", message: t("T-2097") };
    }
    if (result.reason === "CURRENT") {
      return { status: "error", message: t("T-2115") };
    }
    return {
      status: "error",
      message: result.problem === "SHORT" ? t("T-2108") : t("T-2110"),
    };
  }
  revalidatePath("/app/ajustes");
  return { status: "done", message: t("T-2116"), closed: result.closed };
}

/** Prender o apagar la actividad en la comunidad (ADR-175). */
export async function socialVisibilityAction(formData: FormData): Promise<void> {
  const actor = await requireOwnActor();
  const visible = formChecked(formData, "socialVisible");
  await setSocialVisibleAs(await actorContext(actor), visible);
  revalidatePath("/app/ajustes");
  returnToSection("comunidad", { guardado: visible ? "comunidad-on" : "comunidad-off" });
}
