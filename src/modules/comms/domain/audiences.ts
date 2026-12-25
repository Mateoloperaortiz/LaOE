import { canParticipate, listActiveMemberRefs, listTermCommitteeMembers } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";

// Quien está en licencia conserva la consulta de Mi OE, pero queda fuera del push; los anonimizados
// también (ADR-038).

/** Activos y honorarios: la audiencia de un anuncio general, una convocatoria o un recordatorio general. */
export async function membersAudience(): Promise<string[]> {
  const refs = await listActiveMemberRefs({ includeHonorary: true });
  return refs.filter((item) => !item.anonymized).map((item) => item.personId);
}

/** Los miembros del comité en el término vigente (activos y honorarios, sin salida registrada). */
export async function committeeAudience(committeeId: string): Promise<string[]> {
  const term = await getCurrentTerm();
  if (!term) {
    return [];
  }
  const rows = await listTermCommitteeMembers(term.id);
  return rows
    .filter(
      (row) => row.committeeId === committeeId && row.leftAt === null && canParticipate(row.status),
    )
    .map((row) => row.personId);
}
