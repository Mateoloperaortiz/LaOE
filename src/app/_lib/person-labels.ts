import { committeeRolesLabel, type RoleView } from "@/modules/people";
import { t } from "@/shared/copy";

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
