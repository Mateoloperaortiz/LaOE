import "server-only";
import { semesterCards } from "@/app/app/semestre/semester-cards";
import { semesterSummaryFor } from "@/modules/participation";
import { listCommitteeMembershipsByTerm } from "@/modules/people";
import { listAllTerms } from "@/modules/terms";

/** «Tu semestre» en el semestre pedido por código o, si no existe, en el último cerrado; solo uno cerrado trae resumen. */
export async function loadSemester(personId: string, code: string | null) {
  const terms = await listAllTerms();
  const closed = terms
    .filter((term) => term.permanenceClosedAt !== null)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const term = terms.find((item) => item.code === code) ?? closed[0];
  if (!term?.permanenceClosedAt) return { term, closed, summary: null };
  const [summary, byTerm] = await Promise.all([
    semesterSummaryFor(personId, term.id),
    listCommitteeMembershipsByTerm(personId),
  ]);
  const committees = byTerm.find((group) => group.termId === term.id)?.items ?? [];
  return { term, closed, summary: { cards: semesterCards(summary), committees } };
}
