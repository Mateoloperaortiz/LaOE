import "server-only";
import { getOnboarding, listInteractions } from "@/modules/crm";
import {
  getPeopleByIds,
  listCommitteesByIds,
  listSanctionsForPerson,
  sanctionStateFor,
} from "@/modules/people";
import { getPersonPermanence, resultEvaluatorIds } from "@/modules/permanence";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";

/** La permanencia de una persona en el semestre pedido o, si no existe, en el vigente. */
export async function loadPermanence(personId: string, termId: string | null) {
  const [terms, current] = await Promise.all([listAllTerms(), getCurrentTerm()]);
  const term = terms.find((item) => item.id === termId) ?? current;
  if (!term) return null;
  const view = await getPersonPermanence(personId, term);
  const result = view?.result;
  // La suspensión de derechos se lee de people, que es quien la decide (ADR-060): no se recalcula a
  // partir de la lista de sanciones.
  const [committees, people, onboarding, history, sanctions, { suspendedUntil }] =
    await Promise.all([
      listCommitteesByIds(result?.results.map((item) => item.committeeId) ?? []),
      getPeopleByIds(result ? resultEvaluatorIds(result) : []),
      result?.isNew && term.id === current?.id ? getOnboarding(personId, term.id) : null,
      listInteractions(personId, "PERMANENCE", 30),
      listSanctionsForPerson(personId),
      sanctionStateFor(personId),
    ]);
  return {
    terms,
    term,
    closed: term.permanenceClosedAt !== null,
    view,
    committeeNames: new Map(committees.map((item) => [item.id, item.name])),
    personNames: new Map([...people.values()].map((item) => [item.id, item.fullName])),
    pendingSteps: onboarding?.filter((step) => !step.doneAt) ?? [],
    history,
    sanctions,
    suspendedUntil,
  };
}
