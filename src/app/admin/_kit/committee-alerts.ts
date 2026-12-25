import { type listCommitteeViability, VIABILITY_ALERTS } from "@/modules/participation";
import type { listCommitteesMissingRequiredRoles } from "@/modules/people";
import { t, tLabels } from "@/shared/copy";

// Lo que le falta a cada comité, para la Mesa y el tablero de ADMIN.

type CommitteeAlert = { id: string; slug: string; text: string };

export function missingRoleAlerts(
  rows: Awaited<ReturnType<typeof listCommitteesMissingRequiredRoles>>,
): CommitteeAlert[] {
  return rows.flatMap(({ committee, missing }) =>
    missing.map((role) => ({
      id: `cargo-${committee.id}-${role.roleCode}`,
      slug: committee.slug,
      text: t("T-2175", { comité: committee.name, cargo: role.roleLabel }),
    })),
  );
}

/** Sin el cargo obligatorio vacío, que `missingRoleAlerts` da con el nombre del cargo. */
export function viabilityAlerts(
  rows: Awaited<ReturnType<typeof listCommitteeViability>>,
): CommitteeAlert[] {
  const labels = tLabels("T-2264", VIABILITY_ALERTS);
  return rows.flatMap((row) =>
    row.alerts
      .filter((alert) => alert !== "MISSING_REQUIRED")
      .map((alert) => ({
        id: `viabilidad-${row.committeeId}-${alert}`,
        slug: row.committeeSlug,
        text: t("T-2261", { comité: row.committeeName, alerta: labels[alert] ?? alert }),
      })),
  );
}
