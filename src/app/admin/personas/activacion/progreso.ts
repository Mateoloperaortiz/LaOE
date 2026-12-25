// Avance de la campaña de activación (ADR-051). Vive en src/app porque compone el roster de `people` con
// las credenciales de `identity`.

interface RosterRow {
  personId: string;
  committeeId: string;
  /** Con fecha, la persona ya salió de ese comité en el término. */
  leftAt: Date | null;
}

export interface CommitteeProgress {
  activated: number;
  total: number;
}

interface ActivationProgress {
  /** Personas distintas del término: quien está en tres comités cuenta una vez. */
  people: number;
  activated: number;
  byCommittee: Map<string, CommitteeProgress>;
}

/**
 * El total general sale de `eligibleIds`, quien puede entrar hoy: un honorario o alguien en licencia puede
 * no tener comité. `rows` trae también las pertenencias cerradas; cada comité cuenta solo las vigentes
 * de quien puede entrar, que son las que muestra su lista.
 */
export function activationProgress(
  eligibleIds: readonly string[],
  rows: readonly RosterRow[],
  withPassword: ReadonlySet<string>,
): ActivationProgress {
  const people = new Set(eligibleIds);
  const activated = [...people].filter((personId) => withPassword.has(personId)).length;
  const byCommittee = new Map<string, CommitteeProgress>();
  for (const row of rows) {
    if (row.leftAt !== null || !people.has(row.personId)) {
      continue;
    }
    const current = byCommittee.get(row.committeeId) ?? { activated: 0, total: 0 };
    byCommittee.set(row.committeeId, {
      activated: current.activated + (withPassword.has(row.personId) ? 1 : 0),
      total: current.total + 1,
    });
  }
  return { people: people.size, activated, byCommittee };
}
