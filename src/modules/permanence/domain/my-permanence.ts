import type { TermRow } from "@/modules/terms";
import { countPendingFor } from "./evaluations";
import { loadPeopleFacts, loadTermFacts } from "./facts";
import { listMyGroupRoles } from "./group-reads";
import { computePerson, evaluationWindow, type Notice, noticesFor } from "./permanence-pure";
import type { PermanenceConfig, PersonPermanence, TermLike } from "./permanence-types";
import { EMPTY_MANDATORY } from "./snapshot-pure";
import { getSnapshot, snapshotToResult } from "./snapshots";

// La vista propia (ADR-036): en vivo mientras el término está abierto, congelada después. Sirve a
// /app/permanencia, a la barra del inicio y a la pestaña Permanencia de la Persona 360.

interface PersonPermanenceView {
  term: TermLike;
  config: PermanenceConfig;
  result: PersonPermanence;
  /** true cuando se calculó ahora; false cuando viene del snapshot congelado. */
  live: boolean;
  computedAt: Date;
  notices: Notice[];
  /** La ventana de evaluación, para la bandeja del evaluador. */
  window: { opensOn: string; open: boolean };
}

function emptyResult(personId: string): PersonPermanence {
  return {
    personId,
    status: "INACTIVE",
    isNew: false,
    probation: false,
    expulsionWarning: false,
    evaluated: false,
    general: [],
    generalTotal: 0,
    generalMax: 0,
    results: [],
    mandatory: EMPTY_MANDATORY,
  };
}

export async function getPersonPermanence(
  personId: string,
  termOrId: string | TermRow,
  now = new Date(),
): Promise<PersonPermanenceView | null> {
  const termId = typeof termOrId === "string" ? termOrId : termOrId.id;
  const facts = await loadTermFacts(termOrId);
  if (!facts) {
    return null;
  }
  const snapshot = await getSnapshot(personId, termId);
  const live = !snapshot?.frozenAt && !facts.term.permanenceClosedAt;
  let result: PersonPermanence;
  if (live) {
    const [person] = await loadPeopleFacts(facts, [personId]);
    result = person ? computePerson(facts, person, now) : emptyResult(personId);
  } else {
    result = snapshot ? snapshotToResult(snapshot) : emptyResult(personId);
  }
  const roles = await listMyGroupRoles(personId, termId);
  const isEvaluator = roles.evaluates.length > 0;
  const pendingEvaluations = isEvaluator ? await countPendingFor(personId, termId) : 0;
  const notices = noticesFor(facts.term, result, facts.config, now, {
    pendingEvaluations,
    isEvaluator,
  });
  return {
    term: facts.term,
    config: facts.config,
    result,
    live,
    computedAt: live ? now : (snapshot?.computedAt ?? now),
    notices,
    window: evaluationWindow(facts.term, facts.config, now),
  };
}
