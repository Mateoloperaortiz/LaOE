"use client";

import { inputClass } from "@/shared/admin-kit/AdminFields";
import { ActionForm } from "@/shared/ui/ActionForm";
import { submittedText, useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { SheetErrors, SheetField, SheetSubmit } from "./SheetFields";

// Cargar las notas de un jurado de The Challenge pegando su tabla (ADR-103). Con problemas, lo pegado y
// el nombre se conservan.

export interface ImportJuryState {
  errors: string[];
  judge: string;
  text: string;
  attempt: number;
}

const IMPORT_JURY_IDLE: ImportJuryState = { errors: [], judge: "", text: "", attempt: 0 };

type Props = {
  competitionId: string;
  extraId: string;
  action: (state: ImportJuryState, form: FormData) => Promise<ImportJuryState>;
  labels: {
    help: string;
    judge: string;
    sheet: string;
    submit: string;
    pending: string;
    blocked: string;
    /** Con {n}. */
    more: string;
  };
};

export function ImportarJurado({ competitionId, extraId, action, labels }: Props) {
  const [state, submit, pending] = useGuardedActionState(
    action,
    IMPORT_JURY_IDLE,
    ({ previous, payload, message }) => ({
      ...previous,
      attempt: previous.attempt + 1,
      errors: [message],
      judge: submittedText(payload, "judge"),
      text: submittedText(payload, "text"),
    }),
  );
  const id = `jurado-${extraId}`;
  return (
    <ActionForm key={state.attempt} action={submit} className="flex flex-col gap-3">
      <input type="hidden" name="competitionId" value={competitionId} />
      <input type="hidden" name="extraId" value={extraId} />
      <p id={`${id}-ayuda`} className="max-w-prose text-sm text-tinta-suave">
        {labels.help}
      </p>
      <label htmlFor={`${id}-nombre`} className="flex max-w-sm flex-col gap-1">
        <span className="font-semibold">{labels.judge}</span>
        <input
          id={`${id}-nombre`}
          name="judge"
          required
          maxLength={60}
          autoComplete="off"
          defaultValue={state.judge}
          className={inputClass}
        />
      </label>
      <SheetField id={id} label={labels.sheet} autoComplete="off" defaultValue={state.text} />
      <SheetErrors errors={state.errors} labels={labels} />
      <SheetSubmit pending={pending} labels={labels} />
    </ActionForm>
  );
}
