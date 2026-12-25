"use server";

import "server-only";
import { redirect } from "next/navigation";
import { formChecked, formRaw } from "@/app/_lib/form";
import {
  answersFromFormData,
  getPublicForm,
  HONEYPOT_FIELD,
  REJECTION_COPY,
  submitFormAs,
} from "@/modules/forms";
import { getActor, loginUrl } from "@/modules/identity";
import { t } from "@/shared/copy";
import { clientIp, userAgent } from "@/shared/lib/request";
import type { SubmitState } from "./state";

// Envío de un formulario propio (ADR-037): la respuesta vuelve a la misma página con los errores
// por campo o con `?ok=1`; el estado viaja por `useActionState` para conservar lo escrito.

export async function submitAction(
  previous: SubmitState,
  formData: FormData,
): Promise<SubmitState> {
  const slug = formRaw(formData, "slug");
  const target = await getPublicForm(slug);
  if (!target) {
    return { ...previous, message: t("T-860") };
  }
  const actor = await getActor();
  if (target.audience === "MEMBERS" && !actor) {
    redirect(loginUrl(`/f/${slug}`));
  }
  const answers = answersFromFormData(formData, target.parsedFields);
  const identity = {
    firstName: formRaw(formData, "firstName"),
    lastName: formRaw(formData, "lastName"),
    email: formRaw(formData, "email"),
  };
  const result = await submitFormAs(actor, target, {
    identity,
    answers,
    consent: formChecked(formData, "consent"),
    honeypot: formRaw(formData, HONEYPOT_FIELD),
    ip: await clientIp(),
    userAgent: await userAgent(),
  });
  if (!result.ok) {
    const errors: Record<string, string> = {};
    for (const [key, code] of Object.entries(result.errors)) {
      errors[key] = t(code as "T-853");
    }
    // Con errores por campo el mensaje va junto al campo; sin ellos (o con el correo repetido, que en
    // un formulario de miembros no tiene campo), el general del código.
    const needsGeneralMessage = Object.keys(errors).length === 0 || result.code === "DUPLICATE";
    return {
      errors: result.code === "DUPLICATE" ? {} : errors,
      message: needsGeneralMessage ? t(REJECTION_COPY[result.code]) : null,
      values: { ...identity, ...answers },
    };
  }
  // La entrada de una inscripción (ADR-187) viaja en la dirección: es la única vez que sale el código.
  const ticketParam = result.ticket ? `&entrada=${result.ticket}` : "";
  redirect(`/f/${slug}?ok=1${result.registered ? "&inscrito=1" : ""}${ticketParam}`);
}
