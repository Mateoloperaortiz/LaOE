"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt, validInput } from "@/app/_lib/action";
import { type CommandActor, requireAdminContext } from "@/app/_lib/actor";
import { formRecordId, formText } from "@/app/_lib/form";
import {
  approveBudgetAs,
  approveBudgetSchema,
  budgetLinesInputSchema,
  closeBudgetAs,
  openBudgetAs,
  requestBudgetApprovalAs,
  sanctionBudgetAs,
  sanctionBudgetSchema,
  setBudgetLinesAs,
} from "@/modules/finance";

// Detalle de un presupuesto (ADR-059, ADR-060): ADMIN fija rubros, anota la aprobación de
// Desarrollo Estudiantil, pide el aval de la VP Financiera, abre, cierra y anota la sanción. Los
// avales los decide el cargo de la junta, no ADMIN (ADR-195, ADR-208).

const MAX_LINES = 40;

function base(id: string): string {
  return `/admin/presupuestos/${id}`;
}

async function budgetForm(formData: FormData): Promise<[string, CommandActor]> {
  const id = formRecordId(formData, "budgetId", "/admin/presupuestos");
  return [id, await requireAdminContext(base(id))];
}

async function run(id: string, work: () => Promise<unknown>): Promise<void> {
  await attempt(base(id), work);
  revalidatePath(base(id));
  revalidatePath("/admin/presupuestos");
  redirect(`${base(id)}?guardado=1`);
}

export async function setLinesAction(formData: FormData): Promise<void> {
  const [id, actor] = await budgetForm(formData);
  const lines = [];
  for (let index = 0; index < MAX_LINES; index += 1) {
    const name = formText(formData, `line-${index}-name`);
    if (!name) {
      continue;
    }
    lines.push({
      id: formText(formData, `line-${index}-id`) || undefined,
      name,
      assigned: formText(formData, `line-${index}-assigned`) || "0",
      sortOrder: formText(formData, `line-${index}-sortOrder`) || String(index),
    });
  }
  const input = validInput(base(id), budgetLinesInputSchema.safeParse({ lines }), "T-260");
  await run(id, () => setBudgetLinesAs(actor, id, input));
}

export async function approveAction(formData: FormData): Promise<void> {
  const [id, actor] = await budgetForm(formData);
  const input = validInput(
    base(id),
    approveBudgetSchema.safeParse({
      approver: formText(formData, "approver"),
      on: formText(formData, "on"),
    }),
    "T-260",
  );
  await run(id, () => approveBudgetAs(actor, id, input));
}

export async function requestBudgetApprovalAction(formData: FormData): Promise<void> {
  const [id, actor] = await budgetForm(formData);
  await run(id, () =>
    requestBudgetApprovalAs(actor, id, { committeeId: formText(formData, "committeeId") }),
  );
}

export async function openAction(formData: FormData): Promise<void> {
  const [id, actor] = await budgetForm(formData);
  await run(id, () => openBudgetAs(actor, id));
}

export async function closeAction(formData: FormData): Promise<void> {
  const [id, actor] = await budgetForm(formData);
  await run(id, () => closeBudgetAs(actor, id));
}

export async function sanctionAction(formData: FormData): Promise<void> {
  const [id, actor] = await budgetForm(formData);
  const input = validInput(
    base(id),
    sanctionBudgetSchema.safeParse({
      percent: formText(formData, "percent"),
      reason: formText(formData, "reason"),
    }),
    "T-260",
  );
  await run(id, () => sanctionBudgetAs(actor, id, input));
}
