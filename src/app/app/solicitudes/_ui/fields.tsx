"use client";

import { type InputHTMLAttributes, type ReactNode, useState } from "react";

export const inputClass =
  "w-full min-h-11 rounded-xl border border-borde bg-fondo px-3 py-2 text-base text-tinta focus:border-titulo focus:outline-none focus:ring-2 focus:ring-borde";

export function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  return message ? (
    <p id={id} className="text-sm font-semibold text-tinta">
      {message}
    </p>
  ) : null;
}

/** Los atributos que conectan un control con su ayuda (`<id>-help`) y su error (`<id>-error`). */
export function describedControl(id: string, error: string | undefined, help?: string) {
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ");
  return {
    "aria-invalid": Boolean(error),
    "aria-describedby": describedBy || undefined,
    className: inputClass,
  };
}

export function LabeledField({
  id,
  label,
  help,
  error,
  className = "flex flex-col gap-2",
  children,
}: {
  id: string;
  label: string;
  help?: string | undefined;
  error: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {help ? (
        <p id={`${id}-help`} className="text-sm text-tinta-suave">
          {help}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

// Los controles guardan su valor: React restablece el formulario al resolver la acción, incluso si
// devolvió errores, y lo escrito solo se descarta al salir del trámite.

export function TextField({
  id,
  label,
  help,
  error,
  className,
  multiline = false,
  ...input
}: {
  id: string;
  label: string;
  help?: string;
  error: string | undefined;
  className?: string;
  multiline?: boolean;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "name" | "type" | "required" | "maxLength">) {
  const [value, setValue] = useState("");
  const described = describedControl(id, error, help);
  return (
    <LabeledField id={id} label={label} help={help} error={error} className={className}>
      {multiline ? (
        <textarea
          id={id}
          rows={4}
          {...input}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          {...described}
        />
      ) : (
        <input
          id={id}
          {...input}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          {...described}
        />
      )}
    </LabeledField>
  );
}

export function Checkbox(input: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked">) {
  const [checked, setChecked] = useState(false);
  return (
    <input
      type="checkbox"
      {...input}
      checked={checked}
      onChange={(event) => setChecked(event.target.checked)}
    />
  );
}
