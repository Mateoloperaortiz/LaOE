import type { MembershipStatus } from "./access-pure";
import { rolesKey } from "./committee-direction-pure";
import type { RosterColumn } from "./roster-file-pure";
import {
  type ExistingPerson,
  existingRoles,
  type ParsedRole,
  PERSON_FIELDS,
  staysInactive,
  type ValidatedRow,
} from "./roster-pure";

/**
 * Los comités que esta fila le deja escritos a la persona, o `null` si no le escribe ninguno: solo se
 * le cambian a quien queda con membresía vigente. `current` es la membresía que la fila encuentra;
 * quien no tiene la recibe en el estado de la fila.
 */
export function committeesToWrite<Listed>(
  current: Pick<ExistingPerson, "status" | "endReason"> | undefined,
  row: { status?: MembershipStatus | undefined; committees?: Listed[] | undefined },
): Listed[] | null {
  if (row.committees === undefined || row.status === "INACTIVE") {
    return null;
  }
  return staysInactive(current, row.status) ? null : row.committees;
}

export type DiffGroup = "NEW" | "CHANGED" | "UNCHANGED" | "ERROR";

interface DiffRow {
  row: ValidatedRow;
  group: DiffGroup;
  changes: RosterColumn[];
}

/** Los comités de una persona como texto comparable, sin importar el orden. */
function committeesKey(
  items: Array<{ slug: string; roles: ParsedRole[]; transferredIn: boolean }>,
): string {
  return items
    .map(({ slug, roles, transferredIn }) => `${slug}:${rolesKey(roles)}:${transferredIn}`)
    .sort()
    .join("|");
}

/** Las columnas que la fila de verdad le cambiaría a la persona. */
function changedColumns(row: ValidatedRow, current: ExistingPerson): RosterColumn[] {
  const changes: RosterColumn[] = PERSON_FIELDS.filter(
    (field) => row[field] !== undefined && row[field] !== (current[field] ?? ""),
  );
  // Quien sigue de baja conserva su estado (ADR-060, con el aviso T-2208 si fue expulsado) y su fila
  // del término, con la prueba que tuviera. A quien ya existe sin membresía el roster se la crea,
  // traiga o no ESTADO el archivo: eso es un cambio aunque ninguna columna lo diga.
  const wantsOther =
    (row.status !== undefined && row.status !== current.status) ||
    (row.probation !== undefined && row.probation !== current.probation);
  if (current.status === null || (wantsOther && !staysInactive(current, row.status))) {
    changes.push("status");
  }
  const written = committeesToWrite(current, row)?.map((item) => ({
    ...item,
    transferredIn: row.transferSlug === item.slug,
  }));
  const held = current.committees.map((item) => ({ ...item, roles: existingRoles(item) }));
  if (written && committeesKey(written) !== committeesKey(held)) {
    changes.push("committees");
  }
  return changes;
}

/** Qué cambiaría en cada persona; las columnas ausentes no cuentan (modo actualización). */
export function diffRoster(rows: ValidatedRow[], existing: Map<string, ExistingPerson>): DiffRow[] {
  return rows.map((row) => {
    if (row.errors.length > 0) {
      return { row, group: "ERROR", changes: [] };
    }
    const current = row.email ? existing.get(row.email) : undefined;
    if (!current) {
      return { row, group: "NEW", changes: [] };
    }
    const changes = changedColumns(row, current);
    return { row, group: changes.length > 0 ? "CHANGED" : "UNCHANGED", changes };
  });
}
