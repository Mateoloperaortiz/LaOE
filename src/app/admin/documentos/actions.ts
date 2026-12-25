"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, reject } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { withQuery } from "@/app/_lib/search";
import {
  parseArticlesJson,
  publishDocumentAs,
  replaceArticlesAs,
  unpublishDocumentAs,
} from "@/modules/content";
import { t } from "@/shared/copy";
import { generatedIdSchema } from "@/shared/lib/record-id";

// Acciones de /admin/documentos: publicar, despublicar y cargar los artículos desde el JSON del extractor.

const LIST = "/admin/documentos";

function revalidateDocument(id: string): void {
  revalidatePath(LIST);
  revalidatePath(`${LIST}/${id}`);
  revalidatePath("/app/normativa");
  revalidatePath(`/app/normativa/${id}`);
}

export async function publicationAction(formData: FormData): Promise<void> {
  const actor = await requireAdminContext(LIST);
  const id = generatedIdSchema.safeParse(formData.get("id"));
  const intent = formData.get("intent");
  const checksum = z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable()
    .safeParse(formData.get("contentSha256") || null);
  if (!id.success || !checksum.success || (intent !== "publish" && intent !== "unpublish")) {
    redirect(LIST);
  }
  const back = `${LIST}/${id.data}`;
  await attempt(back, () =>
    intent === "publish"
      ? publishDocumentAs(actor, id.data, checksum.data)
      : unpublishDocumentAs(actor, id.data),
  );
  revalidateDocument(id.data);
  redirect(withQuery(back, { estado: intent === "publish" ? "publicado" : "borrador" }));
}

export async function loadArticlesAction(formData: FormData): Promise<void> {
  const actor = await requireAdminContext(LIST);
  const id = generatedIdSchema.safeParse(formData.get("id"));
  const file = formData.get("json");
  if (!id.success || !(file instanceof File)) {
    redirect(LIST);
  }
  const back = `${LIST}/${id.data}`;
  const parsed = parseArticlesJson(await file.text());
  if (!parsed.ok) reject(back, t("T-499", { detalle: parsed.detail }));
  const loaded = await attempt(back, () => replaceArticlesAs(actor, id.data, parsed.data));
  revalidateDocument(id.data);
  redirect(withQuery(back, { cargado: String(loaded) }));
}
