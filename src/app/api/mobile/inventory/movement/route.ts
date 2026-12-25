import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { checkoutAs, returnAs } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../../_lib/access";
import { deliveryPath, mayDeliver, refreshInventory } from "../../_lib/field-operations";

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
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const actor = await mobileActor(deliveryPath);
  if (actor instanceof Response) return actor;
  if (!(await mayDeliver(actor))) return mobileJson({ error: t("T-412") }, 403);
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success) return mobileJson({ error: t("T-4357") }, 422);
  try {
    const context = await actorContext(actor);
    if (data.data.kind === "checkout") await checkoutAs(context, data.data);
    else await returnAs(context, data.data);
    refreshInventory();
    return mobileJson({ ok: true });
  } catch (e) {
    if (e instanceof DomainError) return mobileJson({ error: e.message }, 422);
    if (e instanceof z.ZodError) return mobileJson({ error: t("T-4357") }, 422);
    throw e;
  }
}
