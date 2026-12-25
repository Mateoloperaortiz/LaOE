import { byStart, upcomingView } from "./criteria-pure";
import type {
  AssemblyKindName,
  MandatoryView,
  OccasionFact,
  PersonFacts,
  TermFacts,
} from "./permanence-types";

const ASSEMBLY_KINDS = ["ORDINARY", "BOARD_ELECTION", "RUNOFF"] as const;

type AssemblyFact = OccasionFact & { assemblyKind: AssemblyKindName };
type Standing = "MET" | "MISSING" | "LOST";

interface AssemblyTally {
  attended: number;
  excused: number;
  /** Ya celebradas, sin contar las que tienen excusa aceptada: esas no se pierden. */
  held: number;
  upcoming: number;
}

function tallyOf(assemblies: OccasionFact[], person: PersonFacts, now: Date): AssemblyTally {
  const tally: AssemblyTally = { attended: 0, excused: 0, held: 0, upcoming: 0 };
  for (const { id, startsAt } of assemblies) {
    const excused = person.excused.has(id);
    if (person.attended.has(id)) tally.attended += 1;
    if (excused) tally.excused += 1;
    if (startsAt > now) tally.upcoming += 1;
    else if (!excused) tally.held += 1;
  }
  return tally;
}

/** Perdida: ya se celebró alguna sin registro y no queda otra programada que la reemplace. */
function replaceableStanding(tally: AssemblyTally, required: number): Standing {
  if (tally.attended + tally.excused >= required) {
    return "MET";
  }
  const lost =
    tally.held > tally.attended && tally.attended + tally.upcoming < required - tally.excused;
  return lost ? "LOST" : "MISSING";
}

/** Las vueltas son ocasiones independientes: otra futura o firmada no reemplaza una falta. */
function runoffStanding(
  runoffs: OccasionFact[],
  required: number,
  person: PersonFacts,
  now: Date,
): Standing {
  const unsettled = runoffs.filter(
    (item) => !person.attended.has(item.id) && !person.excused.has(item.id),
  );
  if (runoffs.length - unsettled.length >= required) {
    return "MET";
  }
  return unsettled.some((item) => item.startsAt <= now) ? "LOST" : "MISSING";
}

function inductionFor(
  facts: TermFacts,
  person: PersonFacts,
  now: Date,
): MandatoryView["induction"] {
  const inductions = facts.occasions.filter(
    (item) => item.category === "INDUCTION" && item.status !== "CANCELLED",
  );
  const attended = inductions.some((item) => person.attended.has(item.id));
  const excused = inductions.some((item) => person.excused.has(item.id));
  const available = inductions.length === 0 || inductions.some((item) => item.startsAt > now);
  return {
    required: person.isNew,
    attended,
    excused,
    pending: person.isNew && !attended && !excused && available,
  };
}

/** Las asambleas obligatorias y la inducción de una persona, con lo que le falta y lo que perdió. */
export function mandatoryFor(facts: TermFacts, person: PersonFacts, now: Date): MandatoryView {
  const assemblies = facts.occasions.filter(
    (item): item is AssemblyFact =>
      item.kind === "ASSEMBLY" && item.assemblyKind !== null && item.status !== "CANCELLED",
  );
  const ofKind = (kind: AssemblyKindName) =>
    assemblies.filter((item) => item.assemblyKind === kind);
  const tallies: Record<AssemblyKindName, AssemblyTally> = {
    ORDINARY: tallyOf(ofKind("ORDINARY"), person, now),
    BOARD_ELECTION: tallyOf(ofKind("BOARD_ELECTION"), person, now),
    RUNOFF: tallyOf(ofKind("RUNOFF"), person, now),
  };
  const requirement = person.assemblyRequirement;
  const runoffs = ofKind("RUNOFF");
  const requiredRunoffs = requirement.requiresRunoff
    ? Math.max(1, runoffs.length, requirement.requiredRunoffs ?? 0)
    : 0;
  const standings: Record<AssemblyKindName, Standing> = {
    ORDINARY: replaceableStanding(tallies.ORDINARY, requirement.requiredOrdinary),
    BOARD_ELECTION: replaceableStanding(
      tallies.BOARD_ELECTION,
      requirement.requiresBoardElection ? 1 : 0,
    ),
    RUNOFF: runoffStanding(runoffs, requiredRunoffs, person, now),
  };
  const missing = ASSEMBLY_KINDS.filter((kind) => standings[kind] !== "MET");
  const induction = inductionFor(facts, person, now);
  return {
    required: {
      ordinary: requirement.requiredOrdinary,
      boardElection: requirement.requiresBoardElection,
      runoff: requirement.requiresRunoff,
      runoffCount: requiredRunoffs,
    },
    attended: {
      ordinary: tallies.ORDINARY.attended,
      boardElection: tallies.BOARD_ELECTION.attended > 0,
      runoff: tallies.RUNOFF.attended >= Math.max(1, requiredRunoffs),
      runoffCount: tallies.RUNOFF.attended,
    },
    met: missing.length === 0 && (!induction.required || induction.attended || induction.excused),
    missing,
    lost: ASSEMBLY_KINDS.filter((kind) => standings[kind] === "LOST"),
    excused: ASSEMBLY_KINDS.filter((kind) => tallies[kind].excused > 0),
    upcoming: assemblies
      .filter((item) => item.startsAt > now && !person.attended.has(item.id))
      .sort(byStart)
      .slice(0, 3)
      .map((item) => ({ ...upcomingView(item), assemblyKind: item.assemblyKind })),
    induction,
  };
}
