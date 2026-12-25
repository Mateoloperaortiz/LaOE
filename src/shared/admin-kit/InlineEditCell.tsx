"use client";

import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { t, tList } from "@/shared/copy/client";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { PencilIcon } from "@/shared/ui/icons/PencilIcon";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { type FieldDefinition, INPUT_TYPES } from "./types";

// Edición en línea de una celda del kit (ADR-167): el lápiz abre un campo simple en la misma celda;
// Enter guarda con el mismo `update` del recurso y Esc cancela. Lo que se ve fuera de edición es la
// celda de siempre, que llega ya renderizada del servidor.

export type InlineState = { ok: boolean; message: string | null };

type Props = {
  resourceKey: string;
  id: string;
  field: Pick<FieldDefinition, "name" | "label" | "type" | "options" | "emptyOption" | "required">;
  value: string;
  returnTo: string;
  action: (state: InlineState, formData: FormData) => Promise<InlineState>;
  children: ReactNode;
};

export function InlineEditCell({
  resourceKey,
  id,
  field,
  value,
  returnTo,
  action,
  children,
}: Props) {
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  // El campo es controlado: si el pedido no llega (ADR-118), lo escrito sigue ahí.
  const [draft, setDraft] = useState(value);
  const [state, formAction, pending] = useGuardedActionState(
    action,
    { ok: false, message: null },
    ({ message }) => ({ ok: false, message }),
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const input = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const [editLabel, saveLabel, cancelLabel] = tList("T-4903");

  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);
  // Al abrir, el foco va al campo; al cerrar, vuelve al lápiz, que recién entonces está montado.
  useEffect(() => {
    if (editing) input.current?.focus();
    else if (wasEditing.current) trigger.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (!editing) {
    return (
      <span className="admin-inline-cell">
        <span>{children}</span>
        <button
          ref={trigger}
          type="button"
          className="admin-inline-trigger"
          aria-label={`${editLabel}: ${field.label}`}
          title={`${editLabel}: ${field.label}`}
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
        >
          <PencilIcon size={14} />
        </button>
      </span>
    );
  }
  const cancel = () => setEditing(false);
  return (
    <form
      action={formAction}
      className="admin-inline-form"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <HiddenFields
        values={{ __resource: resourceKey, __id: id, __field: field.name, __returnTo: returnTo }}
      />
      <label htmlFor={inputId} className="sr-only">
        {field.label}
      </label>
      <InlineInput ref={input} id={inputId} field={field} value={draft} onChange={setDraft} />
      <button type="submit" disabled={pending} className="boton-primario min-h-9 px-3 py-1 text-sm">
        {pending ? t("T-1427") : saveLabel}
      </button>
      <button type="button" onClick={cancel} className="boton-secundario min-h-9 px-3 py-1 text-sm">
        {cancelLabel}
      </button>
      {state.message && !state.ok ? (
        <p role="alert" className="w-full text-xs font-semibold text-oe-orange">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function InlineInput({
  ref,
  id,
  field,
  value,
  onChange,
}: {
  ref: RefObject<(HTMLInputElement & HTMLSelectElement) | null>;
  id: string;
  field: Props["field"];
  value: string;
  onChange: (value: string) => void;
}) {
  return field.type === "select" ? (
    <select
      ref={ref}
      id={id}
      name="value"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required={field.required}
      className="admin-input"
    >
      {field.required ? null : <option value="">{field.emptyOption ?? "—"}</option>}
      {(field.options ?? []).map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ) : (
    <input
      ref={ref}
      id={id}
      name="value"
      type={INPUT_TYPES[field.type] ?? "text"}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required={field.required}
      className="admin-input"
    />
  );
}
