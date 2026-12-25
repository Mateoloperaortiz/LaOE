"use client";

import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { t } from "@/shared/copy/client";
import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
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
};

export function ImportJury({ competitionId, extraId, action }: Props) {
  const [state, submit, pending] = useSheetAction(action, IMPORT_JURY_IDLE, (payload) => ({
    judge: formRaw(payload, "judge"),
  }));
  const id = `jurado-${extraId}`;
  return (
    <ActionForm key={state.attempt} action={submit} className="flex flex-col gap-3">
      <input type="hidden" name="competitionId" value={competitionId} />
      <input type="hidden" name="extraId" value={extraId} />
      <SheetHelp id={id}>{t("T-3164")}</SheetHelp>
      <label htmlFor={`${id}-nombre`} className="flex max-w-sm flex-col gap-1">
        <span className="font-semibold">{t("T-3165")}</span>
        <input
          id={`${id}-nombre`}
          name="judge"
          required
          maxLength={60}
          autoComplete="off"
          defaultValue={state.judge}
          className={adminFieldClass}
        />
      </label>
      <SheetField id={id} label={t("T-3166")} autoComplete="off" defaultValue={state.text} />
      <SheetErrors errors={state.errors} />
      <SheetSubmit pending={pending} label={t("T-3167")} />
    </ActionForm>
  );
}
