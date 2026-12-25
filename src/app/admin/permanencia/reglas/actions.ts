"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { type CommandActor, requireAdminContext } from "@/app/_lib/actor";
import { formText, idSchema } from "@/app/_lib/form";
import { listCommitteesForSelection } from "@/modules/people";
import {
  applyTemplateAs,
  commentTableAs,
  copyFromPreviousTermAs,
  createRuleAs,
  deleteRuleAs,
  lockAllCommitteeTablesAs,
  setTableLockAs,
  type TableRef,
  updateRuleAs,
} from "@/modules/permanence";
import { validRule } from "../../_kit/valid-rule";

// Editor de reglas de GH (ADR-036): ADMIN edita cualquier tabla, salta el bloqueo, comenta y
// bloquea. Editar y borrar declaran la tabla que muestra la página; un criterio de otra responde
// T-032 (ADR-072).

function base(termId: string, committeeSlug = ""): string {
  const query = new URLSearchParams({ termId });
  if (committeeSlug) {
    query.set("comite", committeeSlug);
  }
  return `/admin/permanencia/reglas?${query.toString()}`;
}

function refFrom(formData: FormData): { ref: TableRef; back: string } {
  const termId = idSchema.parse(formText(formData, "termId"));
  const committeeId = formText(formData, "committeeId");
  const slug = formText(formData, "comite");
  return {
    ref: {
      termId,
      scope: committeeId ? "COMMITTEE" : "GENERAL",
      committeeId: committeeId ? idSchema.parse(committeeId) : null,
    },
    back: base(termId, slug),
  };
}

function saved(back: string, extra = ""): never {
  revalidatePath("/admin/permanencia/reglas");
  redirect(`${back}&guardado=1${extra}`);
}

/** Un cambio de la tabla que muestra la página; `panel` es el que se reabre si el dominio lo rechaza. */
async function changeTable(
  formData: FormData,
  change: (actor: CommandActor, ref: TableRef) => Promise<unknown>,
  panel = "",
): Promise<never> {
  const { ref, back } = refFrom(formData);
  const actor = await requireAdminContext(back);
  await attempt(`${back}${panel}`, () => change(actor, ref));
  saved(back);
}

export async function saveRuleAction(formData: FormData): Promise<void> {
  const { ref, back } = refFrom(formData);
  const id = formText(formData, "id");
  const panel = `${back}${id ? `&accion=editar&regla=${id}` : "&accion=nueva"}`;
  const actor = await requireAdminContext(back);
  const input = validRule(panel, formData, { committeeScoped: ref.committeeId !== null });
  await attempt<unknown>(panel, () =>
    id
      ? updateRuleAs(actor, ref, idSchema.parse(id), input, { bypassLock: true })
      : createRuleAs(actor, ref, input, { bypassLock: true }),
  );
  saved(back);
}

export async function deleteRuleAction(formData: FormData): Promise<void> {
  await changeTable(formData, (actor, ref) =>
    deleteRuleAs(actor, ref, idSchema.parse(formText(formData, "id")), { bypassLock: true }),
  );
}

export async function copyPreviousAction(formData: FormData): Promise<void> {
  await changeTable(formData, (actor, ref) =>
    copyFromPreviousTermAs(actor, ref, { bypassLock: true }),
  );
}

export async function applyTemplateAction(formData: FormData): Promise<void> {
  const { ref, back } = refFrom(formData);
  const actor = await requireAdminContext(back);
  const n = await attempt(back, () => applyTemplateAs(actor, ref, { bypassLock: true }));
  saved(back, `&referencia=${n}`);
}

export async function lockTableAction(formData: FormData): Promise<void> {
  await changeTable(formData, (actor, ref) =>
    setTableLockAs(actor, ref, formText(formData, "locked") === "1"),
  );
}

export async function commentTableAction(formData: FormData): Promise<void> {
  await changeTable(
    formData,
    (actor, ref) => commentTableAs(actor, ref, formText(formData, "comment").slice(0, 1000)),
    "&accion=comentar",
  );
}

export async function lockAllAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formText(formData, "termId"));
  const back = base(termId);
  const actor = await requireAdminContext(back);
  const committees = await listCommitteesForSelection();
  const n = await attempt(back, () =>
    lockAllCommitteeTablesAs(
      actor,
      termId,
      committees.map((item) => item.id),
    ),
  );
  saved(back, `&bloqueadas=${n}`);
}
