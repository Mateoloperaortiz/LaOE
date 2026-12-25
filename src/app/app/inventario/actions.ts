"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireInventoryAccess } from "@/app/_authz/inventory";
import { attempt, reject } from "@/app/_lib/action";
import { formOptional, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { cancelReservationAs, requestLoanApprovalAs, reserveAs } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { inventoryRange } from "./range";

// Reservar y cancelar desde Mi OE (ADR-150, ADR-191). La disponibilidad y el permiso se vuelven a
// comprobar en el dominio, bajo bloqueo; esta capa solo arma la entrada.

const sourceSchema = z.object({
  sourceKind: z.enum(["COMMITTEE_ASSIGNMENT", "MACROEVENT_APPOINTMENT"]),
  sourceId: z.string().min(1).max(80),
});

function refresh() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin/inventario", "layout");
  revalidatePath("/admin/calendario");
}

/** Lo que comparten la reserva y la solicitud de préstamo; `back` conserva el rango pedido. */
async function materialsForm(formData: FormData) {
  const { actor } = await requireInventoryAccess("/app/inventario");
  const startsAt = formText(formData, "startsAt");
  const endsAt = formText(formData, "endsAt");
  const back = withQuery("/app/inventario", { desde: startsAt, hasta: endsAt });
  const [sourceKind, sourceId] = formText(formData, "source").split(":");
  const source = sourceSchema.safeParse({ sourceKind, sourceId });
  const range = inventoryRange(startsAt, endsAt);
  const itemIds = formData.getAll("itemId");
  if (!source.success || !range || itemIds.length > 100) reject(back, t("T-4357"));
  const lines = itemIds.flatMap((value) => {
    if (typeof value !== "string") return [];
    const quantity = Number(formText(formData, `quantity-${value}`));
    return quantity > 0 ? [{ itemId: value, quantity }] : [];
  });
  return { actor, back, source: source.data, range, lines };
}

async function finishMaterials(
  back: string,
  guardado: string,
  command: () => Promise<unknown>,
): Promise<never> {
  await attempt(back, command, t("T-4357"));
  refresh();
  revalidatePath("/admin/mesa");
  redirect(withQuery(back, { guardado }));
}

export async function reserveAction(formData: FormData): Promise<void> {
  const { actor, back, source, range, lines } = await materialsForm(formData);
  await finishMaterials(back, "1", () =>
    reserveAs(actor, {
      ...source,
      approvalId: formText(formData, "approvalId"),
      requestKey: formText(formData, "requestKey"),
      startsAt: range.start.toISOString(),
      endsAt: range.end.toISOString(),
      collectorId: formOptional(formData, "collectorId"),
      lines,
    }),
  );
}

export async function requestLoanAction(formData: FormData): Promise<void> {
  const { actor, back, source, range, lines } = await materialsForm(formData);
  await finishMaterials(back, "solicitud", async () =>
    requestLoanApprovalAs(actor, {
      ...source,
      id: formText(formData, "requestKey"),
      purpose: z
        .enum(["COMMITTEE_EVENT", "MACROEVENT", "OTHER", "EXCEPTION"])
        .parse(formText(formData, "purpose")),
      title: formText(formData, "title"),
      startsAt: range.start.toISOString(),
      returnAt: range.end.toISOString(),
      eventStartsOn: formText(formData, "eventStartsOn"),
      eventEndsOn: formText(formData, "eventEndsOn"),
      eventApprovalId: formText(formData, "eventApprovalId"),
      minutes: formText(formData, "minutes"),
      supportingRecord: formText(formData, "supportingRecord"),
      lateReason: formText(formData, "lateReason"),
      lines,
    }),
  );
}

export async function cancelReservationAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/app/inventario");
  await attempt(
    "/app/inventario",
    () =>
      cancelReservationAs(actor, {
        reservationId: formText(formData, "reservationId"),
        reason: formText(formData, "reason"),
      }),
    t("T-4357"),
  );
  refresh();
  redirect("/app/inventario?guardado=1");
}
