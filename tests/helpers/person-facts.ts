import { loadPeopleFacts, loadTermFacts } from "@/modules/permanence";

/** Los hechos del término y los de una sola persona, como los recibe el cálculo de permanencia. */
export async function personFacts(termId: string, personId: string) {
  const facts = await loadTermFacts(termId);
  if (!facts) throw new Error("el término no tiene hechos");
  const [person] = await loadPeopleFacts(facts, [personId]);
  if (!person) throw new Error("los hechos no traen a la persona");
  return { facts, person };
}
