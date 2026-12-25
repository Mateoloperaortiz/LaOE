import { SYSTEM_ACTOR } from "@/db/tx";
import { listGroups, seedWorkCommitteesAs } from "@/modules/permanence";

/** Siembra los siete comités de trabajo del término y devuelve sus ids, en el orden en que se listan. */
export async function seedWorkCommittees(termId: string): Promise<string[]> {
  await seedWorkCommitteesAs(SYSTEM_ACTOR, termId);
  const { rows } = await listGroups({
    q: "",
    termId,
    kind: "WORK_COMMITTEE",
    page: 1,
    pageSize: 20,
  });
  return rows.map((row) => row.id);
}
