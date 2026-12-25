import type { rankCommittees } from "@/modules/participation";
import { t } from "@/shared/copy";
import { formatScore, formatShare } from "./figures";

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

const DIFFERENCE = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});

const scoreOrNull = (value: number | null) => (value === null ? null : formatScore(value));

export function committeeEntries(
  ranked: Awaited<ReturnType<typeof rankCommittees>>,
  names: ReadonlyMap<string, string>,
): CommitteePodiumEntry[] {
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
        row.rankingMetric === "COMBINED" ? formatScore(total / 100) : formatShare(total / 10_000),
      rawScore: formatShare(raw / 10_000),
      attendanceScore: formatShare(attendance / 10_000),
      adjustment: t("T-2609", { n: DIFFERENCE.format((attendance - raw) / 100) }),
      occasions: row.occasions,
      ghAverage: scoreOrNull(row.ghAverage),
      ghTotal: scoreOrNull(row.ghTotal),
      activeMembers: row.activeMembers,
      ghNormalized: scoreOrNull(ghNormalized && ghNormalized * 100),
      attendanceNormalized: scoreOrNull(attendanceNormalized && attendanceNormalized * 100),
      ghContribution:
        ghNormalized === null || policy === null
          ? null
          : formatScore(ghNormalized * policy.ghWeight * 100),
      attendanceContribution:
        attendanceNormalized === null || policy === null
          ? null
          : formatScore(attendanceNormalized * policy.attendanceWeight * 100),
    };
  });
}
