import type { ReactNode } from "react";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { governanceAction } from "../actions";

/** El macroevento y el año que se están mirando: los lleva cada formulario. */
export interface GovernanceTarget {
  slug: string;
  year: number;
}

export function GovernanceForm({
  target,
  operation,
  submit,
  className = "",
  children,
}: {
  target: GovernanceTarget;
  operation: "election" | "review" | "proposal" | "decision";
  submit: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <RecordForm
      action={governanceAction}
      className={`${className} flex max-w-2xl flex-col gap-4`.trim()}
      hidden={{ slug: target.slug, year: String(target.year), operation }}
    >
      {children}
      <AdminSubmitButton className="boton-primario self-start" type="submit">
        {submit}
      </AdminSubmitButton>
    </RecordForm>
  );
}

/** Un texto largo; con `min` es obligatorio. */
export function LongText({
  id,
  name = id,
  label,
  min,
  max = 2000,
  defaultValue,
}: {
  id: string;
  name?: string;
  label: string;
  min?: number;
  max?: number;
  defaultValue?: string | undefined;
}) {
  return (
    <Campo id={id} label={label}>
      <textarea
        id={id}
        name={name}
        className={inputClass}
        minLength={min}
        maxLength={max}
        required={min !== undefined}
        defaultValue={defaultValue}
      />
    </Campo>
  );
}
