import { SYSTEM_ACTOR } from "@/db/tx";
import { listGroups, seedWorkCommitteesAs } from "@/modules/permanence";

type SevenIds = [string, string, string, string, string, string, string];

/** Siembra los siete comités de trabajo del término y devuelve sus ids, en el orden en que se listan. */
export async function seedWorkCommittees(termId: string): Promise<SevenIds> {
  await seedWorkCommitteesAs(SYSTEM_ACTOR, termId);
  const { rows } = await listGroups({
    q: "",
    termId,
    kind: "WORK_COMMITTEE",
    page: 1,
    pageSize: 20,
  });
  if (rows.length !== 7) throw new Error(`se listan ${rows.length} comités de trabajo y no siete`);
  return rows.map((row) => row.id) as SevenIds;
}
