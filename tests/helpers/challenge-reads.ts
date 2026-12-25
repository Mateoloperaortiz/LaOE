import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { badgeDefinition, challengeParticipation } from "@/modules/participation/schema";

/** La entrega de esa persona en ese reto, si la tiene. */
export async function participationOf(challengeId: string, personId: string) {
  const [row] = await getDb()
    .select()
    .from(challengeParticipation)
    .where(
      and(
        eq(challengeParticipation.challengeId, challengeId),
        eq(challengeParticipation.personId, personId),
      ),
    );
  return row ?? null;
}

/** El id de una insignia de serie, que traen las migraciones, por su código. */
export async function badgeIdOf(code: string): Promise<string> {
  const [row] = await getDb()
    .select({ id: badgeDefinition.id })
    .from(badgeDefinition)
    .where(eq(badgeDefinition.code, code));
  if (!row) throw new Error(`falta la insignia ${code}`);
  return row.id;
}
