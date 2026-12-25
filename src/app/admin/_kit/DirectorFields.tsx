import { SelectField, TextField } from "@/app/admin/_kit/fields";
import { memberOptions } from "@/app/admin/_kit/members";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { codedOptions } from "@/shared/admin-kit/options";
import { t, tList } from "@/shared/copy";

/** Los campos para nombrar a alguien en la mesa de un macroevento (ADR-060). */
export function DirectorFields({
  roles,
  members,
  idPrefix = "",
}: {
  roles: { code: string; label: string }[];
  members: { personId: string; fullName: string }[];
  idPrefix?: string;
}) {
  const [roleLabel, personLabel] = tList("T-2270");
  const [exception, exceptionHelp] = tList("T-2283");
  return (
    <>
      <SelectField
        id={`${idPrefix}roleCode`}
        label={roleLabel}
        name="roleCode"
        required
        blank="—"
        options={codedOptions(roles)}
        defaultValue=""
      />
      <SelectField
        id={`${idPrefix}personId`}
        label={personLabel}
        name="personId"
        required
        blank="—"
        options={memberOptions(members)}
        defaultValue=""
      />
      <AdminCheckbox id={`${idPrefix}coDirector`} name="coDirector" label={t("T-2153")} />
      <TextField
        id={`${idPrefix}overrideReason`}
        label={exception}
        help={exceptionHelp}
        name="overrideReason"
      />
    </>
  );
}
