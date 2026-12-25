"use client";

import { inputClass } from "@/shared/admin-kit/AdminFields";
import { ActionForm } from "@/shared/ui/ActionForm";
import { submittedText } from "@/shared/ui/use-guarded-action-state";
import { SheetErrors, SheetField, SheetHelp, SheetSubmit, useSheetAction } from "./SheetFields";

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
  const [state, submit, pending] = useSheetAction(action, IMPORT_JURY_IDLE, (payload) => ({
    judge: submittedText(payload, "judge"),
  }));
  const id = `jurado-${extraId}`;
  return (
    <ActionForm key={state.attempt} action={submit} className="flex flex-col gap-3">
      <input type="hidden" name="competitionId" value={competitionId} />
      <input type="hidden" name="extraId" value={extraId} />
      <SheetHelp id={id}>{labels.help}</SheetHelp>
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
