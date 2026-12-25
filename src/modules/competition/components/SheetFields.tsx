"use client";

import type { ComponentProps, ReactNode } from "react";
import { inputClass } from "@/shared/admin-kit/AdminFields";
import { submittedText, useGuardedActionState } from "@/shared/ui/use-guarded-action-state";

// Las piezas de los formularios que reciben una hoja pegada (ADR-094, 095, 098, 101 y 103).

/**
 * El estado de un formulario de hoja pegada. Si la acción no responde, `kept` devuelve sus otros campos
 * escritos y suma un intento: `attempt` es la `key` que remonta el formulario con lo que quedó.
 */
export function useSheetAction<State extends { attempt: number; errors: string[]; text: string }>(
  action: (state: State, form: FormData) => Promise<State>,
  idle: State,
  kept?: (payload: FormData) => Partial<State>,
) {
  return useGuardedActionState(action, idle, ({ previous, payload, message }) => ({
    ...previous,
    ...kept?.(payload),
    attempt: previous.attempt + 1,
    errors: [message],
    text: submittedText(payload, "text"),
  }));
}

/** El desplegable que guarda el formulario. */
export function SheetPanel({
  title,
  open,
  children,
}: {
  title: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <details className="rounded-xl border border-borde p-4" open={open}>
      <summary className="cursor-pointer font-semibold">{title}</summary>
      {children}
    </details>
  );
}

/** La ayuda del campo `id`, que `SheetField` nombra en su `aria-describedby`. */
export function SheetHelp({ id, children }: { id: string; children: string }) {
  return (
    <p id={`${id}-ayuda`} className="max-w-prose text-sm text-tinta-suave">
      {children}
    </p>
  );
}

/** El campo donde se pega la hoja; su ayuda es un `SheetHelp` con el mismo `id`. */
export function SheetField({
  id,
  label,
  rows = 8,
  autoComplete,
  ...rest
}: { id: string; label: string } & Pick<
  ComponentProps<"textarea">,
  "rows" | "autoComplete" | "defaultValue" | "onChange"
>) {
  return (
    <label htmlFor={`${id}-hoja`} className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <textarea
        id={`${id}-hoja`}
        name="text"
        required
        rows={rows}
        spellCheck={false}
        autoComplete={autoComplete}
        aria-describedby={`${id}-ayuda`}
        {...rest}
        className={`${inputClass} font-mono text-sm`}
      />
    </label>
  );
}

const SHOWN = 20;

/** La lista de problemas de una hoja pegada, con las primeras 20 y cuántas más hay. */
export function Issues({ items, more }: { items: string[]; more: string }) {
  return (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
      {items.slice(0, SHOWN).map((item) => (
        <li key={item}>{item}</li>
      ))}
      {items.length > SHOWN ? (
        <li className="list-none">{more.replace("{n}", String(items.length - SHOWN))}</li>
      ) : null}
    </ul>
  );
}

/** Lo que impide guardar la hoja, si hay algo. */
export function SheetErrors({
  errors,
  labels,
}: {
  errors: string[];
  labels: { blocked: string; more: string };
}) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-2 text-oe-orange">
      <p className="font-semibold">{labels.blocked}</p>
      <Issues items={errors} more={labels.more} />
    </div>
  );
}

export function SheetSubmit({
  pending,
  labels,
}: {
  pending: boolean;
  labels: { submit: string; pending: string };
}) {
  return (
    <button type="submit" className="boton-primario min-h-11 self-start" disabled={pending}>
      {pending ? labels.pending : labels.submit}
    </button>
  );
}
