import type { ComponentProps } from "react";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import type { FilterOption } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";

// `Campo` con su control adentro, para los formularios planos del admin.

type FieldProps = { id: string; label: string; help?: string };

export function TextField({
  id,
  label,
  help = "",
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "className">) {
  return (
    <Campo id={id} label={label} help={help}>
      <input id={id} {...input} className={inputClass} />
    </Campo>
  );
}

export function TextAreaField({
  id,
  label,
  help = "",
  ...textarea
}: FieldProps & Omit<ComponentProps<"textarea">, "className">) {
  return (
    <Campo id={id} label={label} help={help}>
      <textarea id={id} {...textarea} className={inputClass} />
    </Campo>
  );
}

export function SelectField({
  id,
  label,
  blank = "—",
  options,
  defaultValue = "",
  ...select
}: Omit<FieldProps, "help"> &
  Omit<ComponentProps<"select">, "className" | "children"> & {
    /** El texto de la opción vacía. */
    blank?: string;
    options: readonly FilterOption[];
  }) {
  return (
    <Campo id={id} label={label}>
      <select id={id} {...select} defaultValue={defaultValue} className={inputClass}>
        <option value="">{blank}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Campo>
  );
}

/** Título, responsable y vencimiento de una tarea nueva. */
export function TaskFields({
  idPrefix,
  assignees,
}: {
  idPrefix: string;
  assignees: readonly FilterOption[];
}) {
  const [title, assignee, due] = tList("T-459");
  return (
    <>
      <TextField id={`${idPrefix}-title`} label={title} name="title" required />
      <SelectField
        id={`${idPrefix}-assignee`}
        label={assignee}
        name="assigneeId"
        options={assignees}
      />
      <TextField id={`${idPrefix}-due`} label={due} name="dueAt" type="datetime-local" />
    </>
  );
}
