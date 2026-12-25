import type { ReactNode } from "react";
import { SelectField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { t } from "@/shared/copy";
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
  hidden,
  className,
  children,
}: {
  context: MacroContext;
  operation: string;
  hidden?: Readonly<Record<string, string>>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <RecordForm
      action={macroeventAction}
      className={className}
      hidden={{ ...context, operation, ...hidden }}
    >
      {children}
    </RecordForm>
  );
}

/** Los integrantes como opciones de un selector. */
export function memberOptions(members: ReadonlyArray<{ personId: string; fullName: string }>) {
  return members.map((member) => ({ value: member.personId, label: member.fullName }));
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
    <SelectField
      id={name}
      label={label}
      name={name}
      defaultValue={selected}
      required={!optional}
      blank={optional ? t("T-2357") : "—"}
      options={memberOptions(members)}
    />
  );
}
