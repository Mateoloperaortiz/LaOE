"use server";

import "server-only";
import { redirect } from "next/navigation";
import { z } from "zod";
import { unsubscribeByToken } from "@/modules/comms";
import { clientIp } from "@/shared/lib/request";

// Sin sesión no hay actor que armar con `actorContext`: la IP que va a la auditoría se lee del
// request (ADR-123).

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

export async function unsubscribeAction(formData: FormData): Promise<void> {
  const parsed = tokenSchema.safeParse(formData.get("token"));
  if (!parsed.success) {
    redirect("/baja/invalido?estado=invalido");
  }
  const ok = await unsubscribeByToken(parsed.data, await clientIp());
  redirect(`/baja/${parsed.data}?estado=${ok ? "listo" : "invalido"}`);
}
