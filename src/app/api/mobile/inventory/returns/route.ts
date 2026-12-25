import { listMyLiveReservations } from "@/modules/inventory";
import { mobileActor, mobileJson } from "../../_lib/access";

export async function GET() {
  const actor = await mobileActor("/app/inventario");
  if (actor instanceof Response) return actor;
  const mine = await listMyLiveReservations(actor.personId);
  return mobileJson({
    personId: actor.personId,
    loans: mine.filter((row) => row.status === "OUT").map(({ id, endsAt }) => ({ id, endsAt })),
  });
}
