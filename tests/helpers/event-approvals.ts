import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { eventApproval } from "@/modules/finance/schema";

/** El aval de evento como quedó guardado. */
export async function approvalOf(id: string) {
  const [row] = await getDb().select().from(eventApproval).where(eq(eventApproval.id, id));
  return row;
}
