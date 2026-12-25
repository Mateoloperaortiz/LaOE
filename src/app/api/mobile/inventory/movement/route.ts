import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { refreshDeliveries } from "@/app/_lib/inventory-refresh";
import { checkoutAs, returnAs } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { mobileJson, mobileWriter } from "../../_lib/access";
import { deliveryPath, mayDeliver } from "../../_lib/field-operations";

const id = z.string().min(1).max(160);
const common = { reservationId: id, requestId: z.string().min(8).max(160) };
const input = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("checkout"),
    ...common,
    collectorId: id,
    barcodes: z.array(id).min(1).max(10000),
  }),
  z.object({
    kind: z.literal("return"),
    ...common,
    note: z.string().max(2000).optional(),
    lines: z
      .array(
        z.object({
          lineId: id,
          quantity: z.number().int().min(1).max(10000),
          damagedQuantity: z.number().int().min(0).max(10000),
          unitIds: z.array(id).max(10000),
          damagedUnitIds: z.array(id).max(10000),
        }),
      )
      .min(1)
      .max(100),
  }),
]);
export async function POST(request: Request) {
  const actor = await mobileWriter(request, deliveryPath);
  if (actor instanceof Response) return actor;
  if (!(await mayDeliver(actor))) return mobileJson({ error: t("T-412") }, 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 422);
  try {
    const context = await actorContext(actor);
    if (parsed.data.kind === "checkout") await checkoutAs(context, parsed.data);
    else await returnAs(context, parsed.data);
    refreshDeliveries();
    return mobileJson({ ok: true });
  } catch (e) {
    return mobileJson({ error: rejectionMessage(e, t("T-4357")) }, 422);
  }
}
