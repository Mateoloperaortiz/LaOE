import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { decideCheckInAs } from "@/modules/participation";
import { checkIn } from "@/modules/participation/schema";
import { seedCheckIn } from "../factories";

type Decide = Parameters<typeof decideCheckInAs>;

/**
 * Para las pruebas que no tratan del alcance: la que manda otra ocasión llama a `decideCheckInAs`
 * con ella (ADR-122).
 */
export async function decideInOwnOccasion(
  actor: Decide[0],
  input: Omit<Decide[1], "occasionId">,
): Promise<void> {
  const [row] = await getDb()
    .select({ occasionId: checkIn.occasionId })
    .from(checkIn)
    .where(eq(checkIn.id, input.checkInId));
  return decideCheckInAs(actor, { ...input, occasionId: row?.occasionId ?? "" });
}

/** Las asistencias importadas de GHPOINTS cuentan como hechos (ADR-067). */
export async function seedImportedCheckIn(occasionId: string, personId: string, at: Date) {
  const id = await seedCheckIn(occasionId, personId, "APPROVED", { source: "IMPORT", at });
  const [row] = await getDb().select().from(checkIn).where(eq(checkIn.id, id));
  if (!row) throw new Error("seed import");
  return row;
}
