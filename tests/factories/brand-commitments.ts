import { getDb } from "@/db/client";
import { financeContract } from "@/modules/finance/schema";

export function seedBrandContract(input: typeof financeContract.$inferInsert) {
  return getDb().insert(financeContract).values(input);
}
