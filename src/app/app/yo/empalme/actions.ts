"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formRaw } from "@/app/_lib/form";
import { getMemberActor } from "@/modules/identity";
import { saveHandoverAs, verifyHandoverAs } from "@/modules/people";
import { saveEditionHandoverAs } from "@/modules/permanence";

// Guardar y verificar el empalme de un cargo propio (ADR-172): el dominio comprueba que la persona
// tenga el cargo en el semestre actual.

const BACK = "/app/yo/empalme";
const ref = z.object({ committeeId: z.string().min(1), roleCode: z.string().min(1) });

type ActorContext = Awaited<ReturnType<typeof actorContext>>;

async function run(
  command: (actor: ActorContext) => Promise<unknown>,
  { errorAnchor, done }: { errorAnchor: string; done: string },
): Promise<never> {
  const actor = await getMemberActor();
  if (!actor) redirect(`/ingresar?next=${encodeURIComponent(BACK)}`);
  try {
    await command(await actorContext(actor));
  } catch (error) {
    redirect(`${BACK}?error=${encodeURIComponent(rejectionMessage(error))}#${errorAnchor}`);
  }
  revalidatePath(BACK);
  redirect(`${BACK}?${done}`);
}

function handoverRef(formData: FormData) {
  return ref.parse({
    committeeId: formData.get("committeeId"),
    roleCode: formData.get("roleCode"),
  });
}

export async function saveHandoverAction(formData: FormData): Promise<void> {
  const input = { ...handoverRef(formData), body: formRaw(formData, "body") };
  await run((actor) => saveHandoverAs(actor, input), {
    errorAnchor: input.committeeId,
    done: "guardado=1",
  });
}

export async function verifyHandoverAction(formData: FormData): Promise<void> {
  const input = handoverRef(formData);
  await run((actor) => verifyHandoverAs(actor, input), {
    errorAnchor: input.committeeId,
    done: "guardado=1",
  });
}

/** El empalme de un cargo en la mesa de un macroevento (ADR-197). */
export async function saveEditionHandoverAction(formData: FormData): Promise<void> {
  await run(
    (actor) =>
      saveEditionHandoverAs(actor, {
        editionId: formRaw(formData, "editionId"),
        roleCode: formRaw(formData, "roleCode"),
        answers: formData.getAll("answers").map(String),
      }),
    { errorAnchor: "empalme-macro", done: "entregado=1#empalme-macro" },
  );
}
