import { z } from "zod";

type MembershipStatus = "ACTIVE" | "ON_LEAVE" | "HONORARY" | "INACTIVE";
type StatusChange = { at: Date; from: MembershipStatus | null; to: MembershipStatus };

interface CommitteeRow {
  committeeId: string;
  joinedAt: Date | null;
  leftAt: Date | null;
  createdAt: Date;
}

interface AuditFact {
  action: string;
  at: Date;
  before: unknown;
  after: unknown;
}

interface CommitteeInterval {
  committeeId: string;
  joinedAt: Date;
  leftAt: Date | null;
}

const snapshotSchema = z.object({
  termId: z.string(),
  committees: z.array(z.object({ committeeId: z.string() })),
});
const singleSchema = z.object({ termId: z.string(), committeeId: z.string() });
const effectiveSchema = z.object({ effectiveAt: z.iso.datetime() });

function effectiveAt(fact: AuditFact): Date {
  const parsed = effectiveSchema.safeParse(fact.after);
  return parsed.success ? new Date(parsed.data.effectiveAt) : fact.at;
}

/** A la misma hora, primero lo que cierra y de último las altas. */
const ACTION_ORDER: Record<string, number> = {
  "committee-membership.closed": 0,
  "committee-membership.set": 1,
  "committee-membership.added": 2,
};

interface MembershipChange {
  inTerm: boolean;
  before: Set<string>;
  after: Set<string>;
  /** Trae todos los comités de la persona, no solo el que cambió. */
  isSnapshot: boolean;
}

/** Los comités de antes y de después de un hecho; `null` si no se deja leer. */
function readChange(fact: AuditFact, termId: string): MembershipChange | null {
  if (fact.action === "committee-membership.set") {
    const before = snapshotSchema.safeParse(fact.before);
    const after = snapshotSchema.safeParse(fact.after);
    if (!before.success || !after.success) return null;
    return {
      inTerm: before.data.termId === termId && after.data.termId === termId,
      before: new Set(before.data.committees.map((row) => row.committeeId)),
      after: new Set(after.data.committees.map((row) => row.committeeId)),
      isSnapshot: true,
    };
  }
  const parsed = singleSchema.safeParse(fact.after);
  if (!parsed.success) return null;
  const only = new Set([parsed.data.committeeId]);
  const closed = fact.action === "committee-membership.closed";
  return {
    inTerm: parsed.data.termId === termId,
    before: closed ? only : new Set(),
    after: closed ? new Set() : only,
    isSnapshot: false,
  };
}

/**
 * La fila actual no demuestra que alguien perteneció sin interrupción: al reingresar cambia o
 * conserva joinedAt y borra leftAt. Los snapshots y altas auditadas separan cada intervalo.
 * Una salida de fecha desconocida descarta el tramo abierto, sin inventar faltas dentro del hueco.
 */
export function presenceCommitteeIntervals(
  rows: readonly CommitteeRow[],
  audits: readonly AuditFact[],
  termId: string,
): CommitteeInterval[] {
  const intervals: CommitteeInterval[] = [];
  const open = new Map<string, Date>();
  const touched = new Set<string>();
  let incomplete = false;
  const ordered = [...audits].sort(
    (a, b) =>
      effectiveAt(a).getTime() - effectiveAt(b).getTime() ||
      (ACTION_ORDER[a.action] ?? 2) - (ACTION_ORDER[b.action] ?? 2),
  );

  function close(committeeId: string, at: Date) {
    const joinedAt = open.get(committeeId);
    if (joinedAt && at > joinedAt) intervals.push({ committeeId, joinedAt, leftAt: at });
    open.delete(committeeId);
  }

  for (const fact of ordered) {
    const change = readChange(fact, termId);
    if (!change) {
      incomplete = true;
      open.clear();
      continue;
    }
    if (!change.inTerm) continue;
    const at = effectiveAt(fact);
    const { before, after } = change;
    const others = change.isSnapshot ? open.keys() : [];
    for (const committeeId of new Set([...before, ...after, ...others])) {
      touched.add(committeeId);
      // Un tramo abierto de un comité que no estaba antes: falta su cierre y no se sabe su fecha.
      if (!before.has(committeeId)) open.delete(committeeId);
      if (!after.has(committeeId)) close(committeeId, at);
      else if (!open.has(committeeId)) open.set(committeeId, at);
    }
  }

  for (const row of rows) {
    const joinedAt = open.get(row.committeeId);
    if (joinedAt) {
      if (row.leftAt) close(row.committeeId, row.leftAt);
      else intervals.push({ committeeId: row.committeeId, joinedAt, leftAt: null });
      open.delete(row.committeeId);
    } else if (!touched.has(row.committeeId) && !incomplete) {
      // Sin ningún cambio auditado, la fila demuestra su estado desde que existe, nunca antes.
      const joinedAt = new Date(Math.max(row.createdAt.getTime(), row.joinedAt?.getTime() ?? 0));
      if (!row.leftAt || row.leftAt > joinedAt)
        intervals.push({ committeeId: row.committeeId, joinedAt, leftAt: row.leftAt });
    }
  }
  return intervals.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
}

/** Antes de la primera evidencia no se proyecta el estado actual sobre todo el semestre. */
export function presenceStatusChanges(input: {
  createdAt: Date;
  status: MembershipStatus;
  changes: readonly StatusChange[];
}): StatusChange[] {
  const ordered = [...input.changes].sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = ordered[0];
  const initial = first?.from ?? first?.to ?? input.status;
  const knownFrom = first && first.at < input.createdAt ? first.at : input.createdAt;
  return [{ at: knownFrom, from: "INACTIVE", to: initial }, ...ordered];
}
