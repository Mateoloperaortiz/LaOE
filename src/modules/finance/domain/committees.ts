import { listCommitteesByIds } from "@/modules/people";

/** Cada fila con el nombre y el slug de su comité, por la API de people. */
export async function withCommittees<Row extends { committeeId: string }>(
  rows: Row[],
): Promise<(Row & { committeeName: string; committeeSlug: string })[]> {
  const refs = await listCommitteesByIds([...new Set(rows.map((row) => row.committeeId))]);
  const byId = new Map(refs.map((ref) => [ref.id, ref]));
  return rows.map((row) => ({
    ...row,
    committeeName: byId.get(row.committeeId)?.name ?? "",
    committeeSlug: byId.get(row.committeeId)?.slug ?? "",
  }));
}

/** El área de Finanzas del comité, a donde lo lleva la respuesta de un aval. */
export async function committeeFinanceUrl(committeeId: string): Promise<string> {
  const [committee] = await listCommitteesByIds([committeeId]);
  return committee ? `/admin/comites/${committee.slug}?area=finanzas` : "/admin";
}
