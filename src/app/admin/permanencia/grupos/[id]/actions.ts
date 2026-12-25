"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireGroupOperator } from "@/app/_authz/group";
import { rejectionMessage } from "@/app/_lib/action";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { findMembersByEmails } from "@/modules/people";
import {
  addMembersAs,
  applyMemberImportAs,
  previewMemberImport,
  removeMemberAs,
  setEvaluatorsAs,
} from "@/modules/permanence";
import type { ImportState } from "@/modules/permanence/components/ImportadorGrupo";
import { t } from "@/shared/copy";
import type { AltaOutcome } from "./alta";

// Operar un grupo (ADR-036): el líder del grupo o ADMIN agrega y quita miembros e importa desde
// CSV; los evaluadores los fija ADMIN.

const idSchema = z.string().regex(/^[a-z0-9-]+$/);
const MAX_CSV_BYTES = 1024 * 1024;

function back(groupId: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/permanencia/grupos/${groupId}`, extra);
}

function rejected(groupId: string, error: unknown): never {
  redirect(back(groupId, { error: rejectionMessage(error) }));
}

function saved(groupId: string, extra: Record<string, string> = { guardado: "1" }): never {
  revalidatePath(back(groupId));
  redirect(back(groupId, extra));
}

export async function addMemberAction(formData: FormData): Promise<void> {
  const groupId = idSchema.parse(formData.get("groupId"));
  const personId = idSchema.parse(formData.get("personId"));
  const { actor } = await requireGroupOperator(groupId, back(groupId));
  // La pantalla dice qué pasó con la persona: entró, volvió o ya estaba (ADR-116).
  let outcome: AltaOutcome;
  try {
    const result = await addMembersAs(actor, groupId, [personId]);
    outcome = result.added === 0 ? "ya-estaba" : result.returned.length > 0 ? "volvio" : "entro";
  } catch (error) {
    rejected(groupId, error);
  }
  saved(groupId, { alta: outcome });
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  const groupId = idSchema.parse(formData.get("groupId"));
  const personId = idSchema.parse(formData.get("personId"));
  const { actor } = await requireGroupOperator(groupId, back(groupId));
  try {
    await removeMemberAs(actor, groupId, personId);
  } catch (error) {
    rejected(groupId, error);
  }
  saved(groupId);
}

export async function setEvaluatorsAction(formData: FormData): Promise<void> {
  const groupId = idSchema.parse(formData.get("groupId"));
  const { actor, isAdmin } = await requireGroupOperator(groupId, back(groupId));
  if (!isAdmin) {
    redirect("/app");
  }
  const emails = formText(formData, "emails")
    .split(/[\s,;]+/)
    .map((email) => email.toLowerCase())
    .filter(Boolean);
  const found = await findMembersByEmails(emails);
  const unknown = emails.filter((email) => !found.has(email));
  if (unknown.length > 0) {
    redirect(back(groupId, { error: t("T-754", { n: 0, m: 0, k: 0, j: unknown.length }) }));
  }
  try {
    await setEvaluatorsAs(
      actor,
      groupId,
      [...found.values()].map((person) => person.id),
    );
  } catch (error) {
    rejected(groupId, error);
  }
  saved(groupId);
}

/** Lo que la pantalla muestra de una importación, revisada o aplicada. */
function importState(result: Awaited<ReturnType<typeof previewMemberImport>>): ImportState {
  const { rows, add, already, inactive, unknown } = result;
  return {
    csv: "",
    rows: rows.map(({ email, name, outcome }) => ({ email, name, outcome })),
    summary: { add, already, inactive, unknown },
    error: null,
    applied: null,
  };
}

/** Dos pasos en el cliente: `preview` lee el archivo y clasifica; `apply` agrega las filas nuevas. */
export async function importAction(
  previous: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const groupId = idSchema.parse(formData.get("groupId"));
  const { actor } = await requireGroupOperator(groupId, back(groupId));
  try {
    if (formText(formData, "step") === "preview") {
      const file = formData.get("archivo");
      if (!(file instanceof File) || file.size === 0 || file.size > MAX_CSV_BYTES) {
        return { ...previous, error: t("T-755"), summary: null, rows: [] };
      }
      const csv = await file.text();
      return { ...importState(await previewMemberImport(groupId, csv)), csv };
    }
    const result = await applyMemberImportAs(actor, groupId, formText(formData, "csv"));
    revalidatePath(back(groupId));
    return { ...importState(result), applied: result.added };
  } catch (error) {
    return { ...previous, error: rejectionMessage(error), summary: null, rows: [] };
  }
}
