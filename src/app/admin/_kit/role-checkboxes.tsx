import { formChecked } from "@/app/_lib/form";
import { type CommitteeRoleRow, MEMBER_ROLE, type RoleView } from "@/modules/people";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { t } from "@/shared/copy";

// Los cargos de una persona en un comité: `role{slot}-CODIGO` y, en los de dirección, `co{slot}-CODIGO`
// para la codirección. `slot` distingue los comités de un formulario que lleva varios.

/** Una casilla por cargo del catálogo, sin Miembro; uno retirado se ofrece solo a quien lo tiene. */
export function RoleCheckboxes({
  idPrefix,
  slot = "",
  roles,
  held,
  canDirect = true,
}: {
  idPrefix: string;
  slot?: number | "";
  roles: CommitteeRoleRow[];
  held: RoleView[];
  canDirect?: boolean;
}) {
  return (
    <ul className="flex list-none flex-col gap-2 p-0">
      {roles.map(({ code, label, isLeadership, retired }) => {
        const mine = held.find((role) => role.roleCode === code);
        if (code === MEMBER_ROLE || (retired && !mine)) return null;
        const locked = isLeadership && !canDirect;
        return (
          <li key={code} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <AdminCheckbox
              id={`${idPrefix}-role${slot}-${code}`}
              name={`role${slot}-${code}`}
              label={label}
              defaultChecked={mine !== undefined}
              disabled={locked}
            />
            {isLeadership ? (
              <AdminCheckbox
                id={`${idPrefix}-co${slot}-${code}`}
                name={`co${slot}-${code}`}
                label={t("T-2153")}
                defaultChecked={mine?.coDirector ?? false}
                disabled={locked}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Los cargos marcados. Uno de dirección que el actor no puede tocar se conserva como está en `held`. */
export function rolesFromForm(
  formData: FormData,
  catalog: CommitteeRoleRow[],
  {
    slot = "",
    held = [],
    canDirect = true,
  }: { slot?: number | ""; held?: RoleView[]; canDirect?: boolean } = {},
): Array<{ roleCode: string; coDirector: boolean }> {
  return catalog.flatMap(({ code, isLeadership }) => {
    if (code === MEMBER_ROLE) return [];
    if (isLeadership && !canDirect) {
      return held
        .filter((role) => role.roleCode === code)
        .map(({ roleCode, coDirector }) => ({ roleCode, coDirector }));
    }
    return formChecked(formData, `role${slot}-${code}`)
      ? [{ roleCode: code, coDirector: formChecked(formData, `co${slot}-${code}`) }]
      : [];
  });
}
