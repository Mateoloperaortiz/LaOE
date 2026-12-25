"use server";

import "server-only";
import { redirect } from "next/navigation";
import { formRaw } from "@/app/_lib/form";
import { UNSUBSCRIBE_TOKEN, unsubscribeByToken } from "@/modules/comms";
import { clientIp } from "@/shared/lib/request";

// Sin sesión no hay actor que armar con `actorContext`: la IP que va a la auditoría se lee del
// request (ADR-123).

export async function unsubscribeAction(formData: FormData): Promise<void> {
  const token = formRaw(formData, "token");
  if (!UNSUBSCRIBE_TOKEN.test(token)) {
    redirect("/baja/invalido?estado=invalido");
  }
  const ok = await unsubscribeByToken(token, await clientIp());
  redirect(`/baja/${token}?estado=${ok ? "listo" : "invalido"}`);
}
