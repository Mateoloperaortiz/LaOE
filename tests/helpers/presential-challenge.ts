import { eq } from "drizzle-orm";
import { challenge } from "@/modules/participation/schema";
import { type Held, holdTransaction } from "./locks";

/** Retiene el reto presencial de la ocasión: ahí se detiene quien decide una asistencia o cancela la ocasión. */
export function holdPresentialChallenge(occasionId: string): Promise<Held> {
  return holdTransaction((tx) =>
    tx
      .select({ id: challenge.id })
      .from(challenge)
      .where(eq(challenge.occasionId, occasionId))
      .for("update"),
  );
}
