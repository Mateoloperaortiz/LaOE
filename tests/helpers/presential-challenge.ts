import { eq } from "drizzle-orm";
import { challenge } from "@/modules/participation/schema";
import { type Held, holdTransaction } from "./locks";

/** Retiene el reto presencial de la ocasión: quien decide una asistencia o la cancela se detiene ahí. */
export function holdPresentialChallenge(occasionId: string): Promise<Held> {
  return holdTransaction((tx) =>
    tx
      .select({ id: challenge.id })
      .from(challenge)
      .where(eq(challenge.occasionId, occasionId))
      .for("update"),
  );
}
