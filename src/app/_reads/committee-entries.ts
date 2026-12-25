import type { rankCommittees } from "@/modules/participation";
import { t } from "@/shared/copy";

/** Valores ya calculados y formateados por el servidor; el cliente solo abre el detalle. */
export interface CommitteePodiumEntry {
  id: string;
  rank: number;
  name: string;
  score: string;
  rawScore: string;
  adjustment: string;
  occasions: number;
  rankingMetric: "COMBINED" | "ATTENDANCE";
  attendanceScore: string;
  ghAverage: string | null;
  ghTotal: string | null;
  activeMembers: number | null;
  ghNormalized: string | null;
  attendanceNormalized: string | null;
  ghContribution: string | null;
  attendanceContribution: string | null;
}

const TWO_DECIMALS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

export function committeeEntries(
  ranked: Awaited<ReturnType<typeof rankCommittees>>,
  names: ReadonlyMap<string, string>,
): CommitteePodiumEntry[] {
  const percentage = new Intl.NumberFormat("es-CO", { ...TWO_DECIMALS, style: "percent" });
  const difference = new Intl.NumberFormat("es-CO", { ...TWO_DECIMALS, signDisplay: "exceptZero" });
  const decimal = new Intl.NumberFormat("es-CO", TWO_DECIMALS);
  const decimalOrNull = (value: number | null) => (value === null ? null : decimal.format(value));
  return ranked.slice(0, 10).map(({ rank, total, row }) => {
    // La precisión visible coincide con la usada por el dominio para asignar los puestos.
    const raw = Math.round(row.rawScore * 10_000);
    const attendance = Math.round(row.attendanceScore * 10_000);
    const { ghNormalized, attendanceNormalized, policy } = row;
    return {
      id: row.committeeId,
      rank,
      name: row.name ?? names.get(row.committeeId) ?? "",
      rankingMetric: row.rankingMetric,
      score:
        row.rankingMetric === "COMBINED"
          ? decimal.format(total / 100)
          : percentage.format(total / 10_000),
      rawScore: percentage.format(raw / 10_000),
      attendanceScore: percentage.format(attendance / 10_000),
      adjustment: t("T-2609", { n: difference.format((attendance - raw) / 100) }),
      occasions: row.occasions,
      ghAverage: decimalOrNull(row.ghAverage),
      ghTotal: decimalOrNull(row.ghTotal),
      activeMembers: row.activeMembers,
      ghNormalized: decimalOrNull(ghNormalized && ghNormalized * 100),
      attendanceNormalized: decimalOrNull(attendanceNormalized && attendanceNormalized * 100),
      ghContribution:
        ghNormalized === null || policy === null
          ? null
          : decimal.format(ghNormalized * policy.ghWeight * 100),
      attendanceContribution:
        attendanceNormalized === null || policy === null
          ? null
          : decimal.format(attendanceNormalized * policy.attendanceWeight * 100),
    };
  });
}
