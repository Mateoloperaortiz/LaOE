import { and, asc, eq, isNull, notInArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { type Actor, type CommandContext, type Executor, runCommand, type Tx } from "@/db/tx";
import { getTerm } from "@/modules/terms";
import { permanenceSnapshot } from "../schema";
import { loadPeopleFacts, loadTermFacts } from "./facts";
import { closedResults, computePerson } from "./permanence-pure";
import type { PersonPermanence } from "./permanence-types";
import { requestRecompute } from "./recompute";
import { parseGeneral, parseMandatory, parseResults, parseStoredResults } from "./snapshot-pure";

// Snapshots persistidos (ADR-036): el recompute corre por outbox con clave por término o por
// persona, toma el lock del término antes de leer los hechos y salta los términos cerrados; las
// filas congeladas no cambian. Las listas (cumplimiento, líder, junta, cierre) leen de aquí.

export interface SnapshotView extends Omit<PersonPermanence, "evaluated"> {
  termId: string;
  computedAt: Date;
  frozenAt: Date | null;
}

function toView(row: typeof permanenceSnapshot.$inferSelect): SnapshotView {
  return {
    termId: row.termId,
    personId: row.personId,
    status: row.status,
    isNew: row.isNew,
    probation: row.probation,
    expulsionWarning: row.expulsionWarning,
    generalTotal: row.generalTotal,
    generalMax: row.generalMax,
    general: parseGeneral(row.general),
    results: parseResults(row.results),
    mandatory: parseMandatory(row.mandatory),
    computedAt: row.computedAt,
    frozenAt: row.frozenAt,
  };
}

/** El snapshot como resultado calculado, para las pantallas que aceptan ambos. */
export function snapshotToResult(view: SnapshotView): PersonPermanence {
  return {
    personId: view.personId,
    status: view.status,
    isNew: view.isNew,
    probation: view.probation,
    expulsionWarning: view.expulsionWarning,
    evaluated: view.status === "ACTIVE" && view.results.length > 0,
    general: view.general,
    generalTotal: view.generalTotal,
    generalMax: view.generalMax,
    results: view.results,
    mandatory: view.mandatory,
  };
}

export async function getSnapshot(personId: string, termId: string): Promise<SnapshotView | null> {
  const [row] = await getDb()
    .select()
    .from(permanenceSnapshot)
    .where(and(eq(permanenceSnapshot.termId, termId), eq(permanenceSnapshot.personId, personId)))
    .limit(1);
  return row ? toView(row) : null;
}

export async function listSnapshots(
  termId: string,
  exec: Executor = getDb(),
): Promise<SnapshotView[]> {
  const rows = await exec
    .select()
    .from(permanenceSnapshot)
    .where(eq(permanenceSnapshot.termId, termId));
  return rows.map(toView);
}

/** Cuándo se calculó el más reciente; nulo si no hay ninguno. */
export function latestComputedAt(snapshots: readonly SnapshotView[]): Date | null {
  return snapshots.reduce<Date | null>(
    (latest, item) => (latest === null || item.computedAt > latest ? item.computedAt : latest),
    null,
  );
}

/**
 * El candado del término que serializa a quien escribe sus snapshots: cada recálculo y el cierre
 * (ADR-116). Dura hasta que termina la transacción que lo toma.
 */
export async function lockTermSnapshots(tx: Tx, termId: string): Promise<void> {
  await shortAdvisoryLock(tx, `permanence:${termId}`);
}

/** Persiste un resultado bajo el candado de snapshots del término. */
export async function saveSnapshot(
  tx: Tx,
  termId: string,
  result: PersonPermanence,
  computedAt: Date,
): Promise<void> {
  const { evaluated: _evaluated, ...stored } = result;
  const values = { termId, ...stored, computedAt };
  await tx
    .insert(permanenceSnapshot)
    .values(values)
    .onConflictDoUpdate({
      target: [permanenceSnapshot.termId, permanenceSnapshot.personId],
      set: values,
      setWhere: isNull(permanenceSnapshot.frozenAt),
    });
}

/**
 * Recalcula los snapshots del término (o solo de una persona) bajo el lock del término. Devuelve
 * cuántas filas escribió; 0 si el término no existe o ya cerró su permanencia.
 */
export async function recomputeSnapshots(
  termId: string,
  personId: string | null = null,
  now = new Date(),
): Promise<number> {
  return getDb().transaction(async (tx) => {
    await lockTermSnapshots(tx, termId);
    const term = await getTerm(termId, tx);
    if (!term || term.permanenceClosedAt) {
      return 0;
    }
    const facts = await loadTermFacts(term, tx);
    const people = await loadPeopleFacts(facts, personId ? [personId] : undefined, tx);
    for (const person of people) {
      await saveSnapshot(tx, termId, computePerson(facts, person, now), now);
    }
    if (!personId || people.length === 0) {
      // Quien ya no tiene pertenencia en el término sale del snapshot (salvo que esté congelado).
      const keep = people.map((person) => person.personId);
      await tx
        .delete(permanenceSnapshot)
        .where(
          and(
            eq(permanenceSnapshot.termId, termId),
            isNull(permanenceSnapshot.frozenAt),
            personId
              ? eq(permanenceSnapshot.personId, personId)
              : notInArray(permanenceSnapshot.personId, keep),
          ),
        );
    }
    return people.length;
  });
}

/**
 * Congela los snapshots del término con su estado final, a partir de lo guardado, que es lo que GH vio
 * y confirmó. Quien la llama ya tiene el candado del término (`lockTermSnapshots`). Si una fila no
 * valida, el cierre entero falla: guardar el vacío al que degrada la lectura borraría ese resultado.
 */
export async function freezeSnapshots(ctx: CommandContext, termId: string, at = new Date()) {
  const rows = await ctx.tx
    .select()
    .from(permanenceSnapshot)
    .where(and(eq(permanenceSnapshot.termId, termId), isNull(permanenceSnapshot.frozenAt)))
    .orderBy(asc(permanenceSnapshot.id))
    .for("update");
  for (const row of rows) {
    const closed = closedResults(storedResults(row));
    await ctx.tx
      .update(permanenceSnapshot)
      .set({ general: closed.general, results: closed.results, frozenAt: at })
      .where(eq(permanenceSnapshot.id, row.id));
  }
}

function storedResults(row: { id: string; general: unknown; results: unknown }) {
  try {
    return parseStoredResults(row);
  } catch (cause) {
    throw new Error(`El snapshot ${row.id} no valida: el cierre no lo congela`, { cause });
  }
}

/** Recalcular ahora desde el admin: encola el recompute del término con su clave. */
export function requestRecomputeAs(actor: Actor, termId: string): Promise<void> {
  return runCommand(actor, (ctx) => requestRecompute(ctx, termId));
}
