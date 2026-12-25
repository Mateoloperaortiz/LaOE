import { listApprovedCheckInsForTerm, listOccasionsForTerm } from "@/modules/participation";
import { listCommitteesByIds, listTermRoster, type TermRosterRow } from "@/modules/people";
import { getTerm, listAllTerms } from "@/modules/terms";
import { tList } from "@/shared/copy";
import { round2 } from "./criteria-pure";
import { groupBy } from "./group-by-pure";
import { type Distribution, distribution } from "./permanence-pure";
import { listSnapshots } from "./snapshots";

// Panel de la junta (ADR-036): indicadores agregados del término sin nombres ni ids de personas. Se
// arma con las lecturas existentes de `people`, `participation` y los snapshots; los comités se
// nombran, las personas nunca.

interface RetentionRow {
  termCode: string;
  /** Personas con alguna pertenencia a comité en el término. */
  withCommittee: number;
  /** De ellas, cuántas tienen pertenencia en el término siguiente (null si no hay siguiente). */
  continued: number | null;
  /** `continued / withCommittee` en porcentaje, null sin datos. */
  retention: number | null;
  /** Personas cuyo primer término es este. */
  newcomers: number;
}

interface CommitteeIndicators {
  committeeId: string;
  committeeName: string;
  members: number;
  newcomers: number;
  enCamino: number;
  enRiesgo: number;
  noAlcanza: number;
  /** Reuniones del comité ya celebradas en el término. */
  meetings: number;
  /** Check-ins aprobados sobre elegibles × reuniones, en porcentaje; null sin reuniones. */
  attendance: number | null;
}

interface CategoryIndicators {
  held: number;
  checkIns: number;
  /** Check-ins aprobados por ocasión celebrada; null sin ocasiones. */
  average: number | null;
}

interface BoardIndicators {
  termId: string;
  termCode: string;
  cards: {
    active: number;
    newcomers: number;
    retention: number | null;
    enCamino: number;
    enRiesgo: number;
    noAlcanza: number;
    meetingAttendance: number | null;
    integrations: number;
    assemblies: number;
  };
  retention: RetentionRow[];
  committees: CommitteeIndicators[];
  integrations: CategoryIndicators;
  assemblies: CategoryIndicators;
  /** Distribución global de estados sobre las filas persona-comité del snapshot. */
  states: Distribution;
  computedAt: Date | null;
}

function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

function distinct(rows: TermRosterRow[]): Set<string> {
  return new Set(rows.map((row) => row.personId));
}

function alive(row: TermRosterRow, at: Date): boolean {
  return (row.joinedAt === null || row.joinedAt <= at) && (row.leftAt === null || row.leftAt > at);
}

/** Retención término a término: de quienes tenían comité en T, cuántos lo tienen en T+1 (T-826). */
async function retentionByTerm(): Promise<RetentionRow[]> {
  const terms = (await listAllTerms()).slice().sort((a, b) => a.code.localeCompare(b.code));
  const rosters = new Map<string, TermRosterRow[]>();
  for (const term of terms) {
    rosters.set(term.id, await listTermRoster(term.id));
  }
  return terms.map((term, index) => {
    const rows = rosters.get(term.id) ?? [];
    const people = distinct(rows);
    const next = terms[index + 1];
    const nextPeople = next ? distinct(rosters.get(next.id) ?? []) : null;
    const continued = nextPeople ? [...people].filter((id) => nextPeople.has(id)).length : null;
    return {
      termCode: term.code,
      withCommittee: people.size,
      continued,
      retention: continued === null ? null : percent(continued, people.size),
      newcomers: distinct(rows.filter((row) => row.firstTermId === term.id)).size,
    };
  });
}

type HeldOccasion = { id: string; startsAt: Date };
type CheckInsOf = (occasion: HeldOccasion) => number;

/** Asistencia a las reuniones de un comité, sobre quienes pertenecían el día de cada una. */
function meetingAttendance(
  rows: TermRosterRow[],
  meetings: HeldOccasion[],
  checkInsOf: CheckInsOf,
): number | null {
  if (meetings.length === 0) {
    return null;
  }
  let eligible = 0;
  let attended = 0;
  for (const meeting of meetings) {
    eligible += rows.filter((row) => alive(row, meeting.startsAt)).length;
    attended += checkInsOf(meeting);
  }
  return percent(attended, eligible);
}

/** El promedio de la asistencia de los comités, cada uno con el peso de sus reuniones. */
function overallAttendance(committees: CommitteeIndicators[]): number | null {
  let sum = 0;
  let meetings = 0;
  for (const item of committees) {
    if (item.attendance !== null) {
      sum += item.attendance * item.meetings;
      meetings += item.meetings;
    }
  }
  return meetings > 0 ? Math.round(sum / meetings) : null;
}

function categoryIndicators(held: HeldOccasion[], checkInsOf: CheckInsOf): CategoryIndicators {
  const checkIns = held.reduce((acc, item) => acc + checkInsOf(item), 0);
  return {
    held: held.length,
    checkIns,
    average: held.length > 0 ? round2(checkIns / held.length) : null,
  };
}

export async function boardIndicators(
  termId: string,
  now = new Date(),
): Promise<BoardIndicators | null> {
  const term = await getTerm(termId);
  if (!term) {
    return null;
  }
  const roster = await listTermRoster(termId);
  const snapshots = await listSnapshots(termId);
  const occasions = await listOccasionsForTerm(termId, ["OPEN", "CLOSED"]);
  const checkIns = await listApprovedCheckInsForTerm(termId);
  const retention = await retentionByTerm();
  const committeeIds = [...new Set(roster.map((row) => row.committeeId))];
  const names = new Map((await listCommitteesByIds(committeeIds)).map((c) => [c.id, c.name]));
  const held = occasions.filter((item) => item.startsAt <= now);
  const byOccasion = groupBy(checkIns, (item) => item.occasionId);
  const checkInsOf: CheckInsOf = (item) => byOccasion.get(item.id)?.length ?? 0;
  const committeeResults = snapshots
    .filter((item) => item.status === "ACTIVE")
    .flatMap((item) => item.results);
  const committees: CommitteeIndicators[] = committeeIds
    .map((committeeId) => {
      const rows = roster.filter((row) => row.committeeId === committeeId);
      const meetings = held.filter(
        (item) => item.category === "COMMITTEE_MEETING" && item.committeeId === committeeId,
      );
      const { enCamino, enRiesgo, noAlcanza } = distribution(
        committeeResults.filter((item) => item.committeeId === committeeId),
      );
      return {
        committeeId,
        committeeName: names.get(committeeId) ?? "",
        members: distinct(rows.filter((row) => row.leftAt === null && row.status === "ACTIVE"))
          .size,
        newcomers: distinct(rows.filter((row) => row.firstTermId === termId)).size,
        enCamino,
        enRiesgo,
        noAlcanza,
        meetings: meetings.length,
        attendance: meetingAttendance(rows, meetings, checkInsOf),
      };
    })
    .sort((a, b) => a.committeeName.localeCompare(b.committeeName, "es"));
  const integrations = categoryIndicators(
    held.filter((item) => item.category === "INTEGRATION"),
    checkInsOf,
  );
  const assemblies = categoryIndicators(
    held.filter((item) => item.kind === "ASSEMBLY"),
    checkInsOf,
  );
  const states = distribution(committeeResults);
  const previous = retention.find((_row, index) => retention[index + 1]?.termCode === term.code);
  return {
    termId,
    termCode: term.code,
    cards: {
      active: distinct(roster.filter((row) => row.status === "ACTIVE" && row.leftAt === null)).size,
      newcomers: distinct(roster.filter((row) => row.firstTermId === termId)).size,
      retention: previous?.retention ?? null,
      enCamino: states.enCamino,
      enRiesgo: states.enRiesgo,
      noAlcanza: states.noAlcanza,
      meetingAttendance: overallAttendance(committees),
      integrations: integrations.held,
      assemblies: assemblies.held,
    },
    retention,
    committees,
    integrations,
    assemblies,
    states,
    computedAt: snapshots.reduce<Date | null>(
      (acc, item) => (acc === null || item.computedAt > acc ? item.computedAt : acc),
      null,
    ),
  };
}

export interface BoardExportRow {
  id: string;
  indicator: string;
  committee: string;
  term: string;
  value: number | string;
}

/**
 * Formato largo para el CSV de la junta (T-837): un indicador por fila, sin personas, con las
 * etiquetas de la pantalla.
 */
export function boardExportRows(data: BoardIndicators): BoardExportRow[] {
  const cards = tList("T-823");
  const retention = tList("T-825");
  const committees = tList("T-828");
  const row = (
    indicator: string,
    committee: string,
    term: string,
    value: number | null,
  ): BoardExportRow => ({
    id: `${indicator}:${committee}:${term}`,
    indicator,
    committee,
    term,
    value: value ?? "",
  });
  const { termCode } = data;
  return [
    row(cards[0], "", termCode, data.cards.active),
    row(cards[1], "", termCode, data.cards.newcomers),
    row(cards[2], "", termCode, data.cards.retention),
    row(cards[3], "", termCode, data.cards.enCamino),
    row(cards[4], "", termCode, data.cards.enRiesgo),
    row(cards[5], "", termCode, data.cards.noAlcanza),
    row(cards[6], "", termCode, data.cards.meetingAttendance),
    row(cards[7], "", termCode, data.cards.integrations),
    row(cards[8], "", termCode, data.cards.assemblies),
    ...data.retention.flatMap((item) => [
      row(retention[1], "", item.termCode, item.withCommittee),
      row(retention[2], "", item.termCode, item.continued),
      row(retention[3], "", item.termCode, item.retention),
      row(retention[4], "", item.termCode, item.newcomers),
    ]),
    ...data.committees.flatMap((item) => [
      row(committees[1], item.committeeName, termCode, item.members),
      row(committees[2], item.committeeName, termCode, item.enCamino),
      row(committees[3], item.committeeName, termCode, item.enRiesgo),
      row(committees[4], item.committeeName, termCode, item.noAlcanza),
      row(committees[5], item.committeeName, termCode, item.meetings),
      row(committees[6], item.committeeName, termCode, item.attendance),
    ]),
  ];
}
