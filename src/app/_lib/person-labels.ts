import { committeeRolesLabel, type MembershipStatus, type RoleView } from "@/modules/people";
import { t, tLabels } from "@/shared/copy";

const STATUS_CODES = [
  "ACTIVE",
  "ON_LEAVE",
  "HONORARY",
  "INACTIVE",
] as const satisfies readonly MembershipStatus[];

export function statusLabel(status: MembershipStatus): string {
  return tLabels("T-381", STATUS_CODES)[status] ?? status;
}

/** "{cargos} de {comité}" (T-370): todos los cargos vivos, con codirección; Miembro si no hay ninguno. */
export function roleInCommittee(
  item: { roleLabel: string; roles: readonly RoleView[] },
  committeeName: string,
): string {
  return t("T-370", {
    cargo: committeeRolesLabel(item.roles, item.roleLabel),
    comité: committeeName,
  });
}
