import type { ComponentProps, ReactNode } from "react";
import { Campo, inputClass as campoClass } from "@/shared/admin-kit/AdminFields";
import type { FilterOption } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";

// Los campos de los formularios planos del admin: `Campo` con su control adentro, y los de rótulo
// pequeño que usan los paneles.

type FieldProps = { id: string; label: string; help?: string };

export function TextField({
  id,
  label,
  help = "",
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "className">) {
  return (
    <Campo id={id} label={label} help={help}>
      <input id={id} {...input} className={campoClass} />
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
      <textarea id={id} {...textarea} className={campoClass} />
    </Campo>
  );
}

export function SelectField({
  id,
  label,
  help = "",
  blank,
  options,
  ...select
}: FieldProps &
  Omit<ComponentProps<"select">, "className" | "children"> & {
    /** La opción vacía del comienzo, si la hay. */
    blank?: string;
    options: readonly FilterOption[];
  }) {
  return (
    <Campo id={id} label={label} help={help}>
      <select id={id} {...select} className={campoClass}>
        {blank === undefined ? null : <option value="">{blank}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Campo>
  );
}

/** Opciones de una lista de registros con nombre: comités, rubros, personas. */
export function namedOptions(rows: ReadonlyArray<{ id: string; name: string }>): FilterOption[] {
  return rows.map((row) => ({ value: row.id, label: row.name }));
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
        blank="—"
        options={assignees}
        defaultValue=""
      />
      <TextField id={`${idPrefix}-due`} label={due} name="dueAt" type="datetime-local" />
    </>
  );
}

/** Un control con su rótulo pequeño encima; la etiqueta lo envuelve, así que no pide `id`. */
export function LabeledField({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega en `children`
    <label className="flex flex-col gap-1">
      <span className="eyebrow text-xs">{label}</span>
      {children}
    </label>
  );
}

/** El mismo rótulo para un control que ya tiene `id`. */
export function LabeledControl({
  id,
  label,
  children,
}: {
  id: string;
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="eyebrow text-xs">
        {label}
      </label>
      {children}
    </div>
  );
}

export function ReasonField({
  label,
  help,
  defaultValue,
}: {
  label: string;
  help?: string;
  defaultValue?: string;
}) {
  return (
    <LabeledField label={label}>
      <textarea
        name="reason"
        required
        rows={3}
        defaultValue={defaultValue}
        className={inputClass}
      />
      {help ? <span className="text-xs text-tinta-suave">{help}</span> : null}
    </LabeledField>
  );
}
