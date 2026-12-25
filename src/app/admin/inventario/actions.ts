"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireInventoryAccess } from "@/app/_authz/inventory";
import { attempt } from "@/app/_lib/action";
import { formChecked, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  adjustStockAs,
  cancelReservationAs,
  createItemAs,
  decideLoanApprovalAs,
  manageIncidentAs,
  referIncidentAs,
  setReservationGrantAs,
  updateItemAs,
  writeOffAs,
} from "@/modules/inventory";
import { setLogisticsDirectorAs } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { INVENTORY_PATHS, type InventoryTab } from "./_ui/tabs";

// Las acciones de la VP administrativa (ADR-150). Cada una vuelve a su pestaña con lo que acaba de
// pasar en la dirección, y con el registro abierto cuando lo hay.

type Origin = { tab: InventoryTab; keep?: Record<string, string> };

async function run<T>(
  origin: Origin,
  work: () => Promise<T>,
  after?: (result: T) => Record<string, string>,
) {
  const back = withQuery(INVENTORY_PATHS[origin.tab], origin.keep ?? {});
  const result = await attempt(back, work, t("T-4357"));
  revalidatePath("/admin/inventario", "layout");
  revalidatePath("/app/inventario");
  redirect(withQuery(back, { ...after?.(result), guardado: "1" }));
}

function selectedUnits(formData: FormData): string[] {
  return z.array(z.string().min(1).max(80)).max(10000).parse(formData.getAll("unitId"));
}

export async function createItemAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario", "MANAGE");
  await run(
    { tab: "materiales" },
    () =>
      createItemAs(actor, {
        name: formText(formData, "name"),
        mode: z.enum(["UNIT", "QUANTITY"]).parse(formText(formData, "mode")),
        total: Number(formText(formData, "total")),
        location: formText(formData, "location"),
        box: formText(formData, "box"),
      }),
    (created) => ({ material: created.id }),
  );
}

export async function updateItemAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario", "MANAGE");
  const itemId = formText(formData, "itemId");
  await run({ tab: "materiales", keep: { material: itemId } }, () =>
    updateItemAs(actor, {
      itemId,
      name: formText(formData, "name"),
      location: formText(formData, "location"),
      box: formText(formData, "box"),
      active: formChecked(formData, "active"),
    }),
  );
}

export async function adjustStockAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario", "MANAGE");
  const itemId = formText(formData, "itemId");
  await run({ tab: "materiales", keep: { material: itemId } }, () => {
    const unitIds = selectedUnits(formData);
    const intent = formText(formData, "intent");
    return adjustStockAs(actor, {
      itemId,
      delta:
        intent === "remove"
          ? -unitIds.length
          : intent === "release"
            ? 0
            : Number(formText(formData, "delta") || "0"),
      releaseQuarantine:
        intent === "release"
          ? unitIds.length
          : Number(formText(formData, "releaseQuarantine") || "0"),
      reason: formText(formData, "reason"),
      unitIds,
    });
  });
}

export async function grantAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario/logistica", "MANAGE");
  await run({ tab: "logistica" }, () =>
    setReservationGrantAs(actor, {
      sourceKind: z
        .enum(["COMMITTEE_ASSIGNMENT", "MACROEVENT_APPOINTMENT"])
        .parse(formText(formData, "sourceKind")),
      sourceId: formText(formData, "sourceId"),
      enabled: formText(formData, "enabled") === "true",
    }),
  );
}

export async function directorAction(formData: FormData): Promise<void> {
  const { actor, context, session } = await requireInventoryAccess(
    "/admin/inventario/logistica",
    "MANAGE",
  );
  await run({ tab: "logistica" }, () => {
    const [kind, id] = formText(formData, "scope").split(":");
    if (!context.termId || !id || (kind !== "COMMITTEE" && kind !== "MACROEVENT"))
      throw new DomainError(t("T-4357"));
    return setLogisticsDirectorAs(
      { ...actor, isAdmin: session.isAdmin },
      kind === "COMMITTEE"
        ? { kind, committeeId: id, termId: context.termId }
        : { kind, editionId: id },
      {
        personId: formText(formData, "personId"),
        assigned: formText(formData, "assigned") !== "false",
        coDirector: formChecked(formData, "coDirector"),
      },
    );
  });
}

export async function cancelReservationAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario/prestamos", "MANAGE");
  const reservationId = formText(formData, "reservationId");
  await run({ tab: "prestamos", keep: { reserva: reservationId } }, () =>
    cancelReservationAs(actor, { reservationId, reason: formText(formData, "reason") }),
  );
}

export async function writeOffAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario/prestamos", "MANAGE");
  const reservationId = formText(formData, "reservationId");
  await run({ tab: "prestamos", keep: { reserva: reservationId } }, () => {
    const unitIds = selectedUnits(formData);
    return writeOffAs(actor, {
      reservationId,
      requestId: formText(formData, "requestId"),
      lineId: formText(formData, "lineId"),
      quantity:
        formText(formData, "mode") === "UNIT"
          ? unitIds.length
          : Number(formText(formData, "quantity")),
      unitIds,
      reason: formText(formData, "reason"),
    });
  });
}

export async function manageIncidentAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario/novedades", "MANAGE");
  const incidentId = formText(formData, "incidentId");
  await run({ tab: "novedades", keep: { novedad: incidentId } }, () =>
    manageIncidentAs(actor, {
      incidentId,
      management: formText(formData, "management"),
      status: formText(formData, "intent") === "resolve" ? "RESOLVED" : "OPEN",
    }),
  );
}

export async function referIncidentAction(formData: FormData): Promise<void> {
  const { actor } = await requireInventoryAccess("/admin/inventario/novedades", "MANAGE");
  const incidentId = formText(formData, "incidentId");
  await run({ tab: "novedades", keep: { novedad: incidentId } }, () =>
    referIncidentAs(actor, { incidentId }),
  );
}

export async function decideLoanAction(formData: FormData) {
  const path = "/admin/inventario/prestamos";
  const { actor } = await requireInventoryAccess(path, "MANAGE");
  await attempt(
    path,
    () =>
      decideLoanApprovalAs(actor, formText(formData, "id"), {
        decision: z.enum(["APPROVED", "REJECTED"]).parse(formText(formData, "decision")),
        note: formText(formData, "note"),
      }),
    t("T-260"),
  );
  revalidatePath(path);
  revalidatePath("/admin/mesa");
  revalidatePath("/app/inventario");
  redirect(withQuery(path, { guardado: "1" }));
}
