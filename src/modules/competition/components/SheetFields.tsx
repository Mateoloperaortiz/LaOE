"use client";

import type { ComponentProps } from "react";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { t } from "@/shared/copy/client";
import { formRaw } from "@/shared/lib/form-data";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";

// Las piezas de los formularios que reciben una hoja pegada.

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
    text: formRaw(payload, "text"),
  }));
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
        className={`${adminFieldClass} font-mono text-sm`}
      />
    </label>
  );
}

const MAX_SHOWN = 20;

/** Los primeros problemas de una hoja pegada y cuántos más hay. */
export function Issues({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
      {items.slice(0, MAX_SHOWN).map((item) => (
        <li key={item}>{item}</li>
      ))}
      {items.length > MAX_SHOWN ? (
        <li className="list-none">{t("T-2922", { n: items.length - MAX_SHOWN })}</li>
      ) : null}
    </ul>
  );
}

/** Lo que impide guardar la hoja, si hay algo. */
export function SheetErrors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-2 text-oe-orange">
      <p className="font-semibold">{t("T-2924")}</p>
      <Issues items={errors} />
    </div>
  );
}

export function SheetSubmit({
  pending,
  label,
  pendingLabel = t("T-3020"),
}: {
  pending: boolean;
  label: string;
  pendingLabel?: string;
}) {
  return (
    <button type="submit" className="boton-primario min-h-11 self-start" disabled={pending}>
      {pending ? pendingLabel : label}
    </button>
  );
}
