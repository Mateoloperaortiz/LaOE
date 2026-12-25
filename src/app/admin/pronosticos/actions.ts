"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAreaContext } from "@/app/_authz/admin-area";
import { attempt } from "@/app/_lib/action";
import type { CommandActor } from "@/app/_lib/actor";
import { formLines, formRecordId, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  cancelMarketAs,
  createMarketAs,
  openMarketAs,
  resolveMarketAs,
  setMatchCapAs,
} from "@/modules/predictions";
import { t } from "@/shared/copy";

// Los pronósticos del Athletic, del lado de quien los maneja (ADR-197). El dominio comprueba quién
// lidera el Athletic y quién decide por Gestión Humana; la acción lee el formulario.

const PAGE = "/admin/pronosticos";

async function run(work: (actor: CommandActor) => Promise<unknown>) {
  const actor = await requireAreaContext(PAGE);
  await attempt(PAGE, () => work(actor), t("T-260"));
  revalidatePath(PAGE);
  revalidatePath("/app/pronosticos");
  redirect(withQuery(PAGE, { guardado: "1" }));
}

export async function setCapAction(formData: FormData): Promise<void> {
  await run((actor) => setMatchCapAs(actor, Number.parseInt(formText(formData, "cap"), 10)));
}

export async function createMarketAction(formData: FormData): Promise<void> {
  const occasionId = formRecordId(formData, "occasionId", PAGE);
  await run((actor) =>
    createMarketAs(actor, {
      occasionId,
      title: formText(formData, "title"),
      options: formLines(formData, "options"),
    }),
  );
}

export async function openMarketAction(formData: FormData): Promise<void> {
  const marketId = formRecordId(formData, "marketId", PAGE);
  await run((actor) => openMarketAs(actor, marketId));
}

export async function cancelMarketAction(formData: FormData): Promise<void> {
  const marketId = formRecordId(formData, "marketId", PAGE);
  await run((actor) => cancelMarketAs(actor, marketId));
}

export async function resolveMarketAction(formData: FormData): Promise<void> {
  const marketId = formRecordId(formData, "marketId", PAGE);
  const optionId = formRecordId(formData, "optionId", PAGE);
  await run((actor) => resolveMarketAs(actor, marketId, optionId));
}
