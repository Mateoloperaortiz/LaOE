import type { ComponentProps, ReactNode } from "react";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";

// `Campo` con su control adentro, para los formularios planos de Personas y de la vista del comité.

type FieldProps = { id: string; label: string; help?: string };

export type Option = { value: string; label: string };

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
  help = "",
  blank,
  options,
  ...select
}: FieldProps &
  Omit<ComponentProps<"select">, "className" | "children"> & {
    /** La opción vacía del comienzo, si la hay. */
    blank?: string;
    options: readonly Option[];
  }) {
  return (
    <Campo id={id} label={label} help={help}>
      <select id={id} {...select} className={inputClass}>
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
export function namedOptions(rows: ReadonlyArray<{ id: string; name: string }>): Option[] {
  return rows.map((row) => ({ value: row.id, label: row.name }));
}

/** El encabezado de las tablas con borde; `children` agrega la columna que no lleva texto a la vista. */
export function TableHead({
  labels,
  children,
}: {
  labels: readonly string[];
  children?: ReactNode;
}) {
  return (
    <thead className="eyebrow bg-fondo-suave text-xs">
      <tr>
        {labels.map((label) => (
          <th scope="col" key={label} className="px-3 py-2">
            {label}
          </th>
        ))}
        {children}
      </tr>
    </thead>
  );
}

/** El encabezado de las tablas sin borde. */
export function PlainTableHead({ labels }: { labels: readonly string[] }) {
  return (
    <thead>
      <tr className="text-left">
        {labels.map((label) => (
          <th scope="col" key={label} className="eyebrow py-2 pr-4 text-xs">
            {label}
          </th>
        ))}
      </tr>
    </thead>
  );
}
