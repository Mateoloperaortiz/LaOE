import type { ReactNode } from "react";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { macroeventAction } from "../actions";

export interface MacroContext {
  slug: string;
  termId: string;
  area: string;
  editionId: string;
}

/** Un formulario de la vista: la acción sabe por `context` y `operation` qué cambiar y a dónde volver. */
export function MacroForm({
  context,
  operation,
  className,
  children,
}: {
  context: MacroContext;
  operation: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ActionForm action={macroeventAction} className={className}>
      <AdminFormBody>
        {Object.entries({ ...context, operation }).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {children}
      </AdminFormBody>
    </ActionForm>
  );
}

export function MemberSelect({
  members,
  name,
  label,
  selected = "",
  optional = false,
}: {
  members: Array<{ personId: string; fullName: string }>;
  name: string;
  label: string;
  selected?: string;
  optional?: boolean;
}) {
  return (
    <Campo id={name} label={label}>
      <select
        id={name}
        name={name}
        defaultValue={selected}
        required={!optional}
        className={inputClass}
      >
        <option value="">{optional ? t("T-2357") : "—"}</option>
        {members.map((member) => (
          <option key={member.personId} value={member.personId}>
            {member.fullName}
          </option>
        ))}
      </select>
    </Campo>
  );
}
