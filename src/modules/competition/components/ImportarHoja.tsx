"use client";

import { ActionForm } from "@/shared/ui/ActionForm";
import { SheetErrors, SheetField, SheetHelp, SheetSubmit, useSheetAction } from "./SheetFields";

// Cargar datos pegando una hoja, sin más campos: los capitanes (ADR-095) y los poderes (ADR-098). Si la casa encuentra problemas, lo pegado se conserva
// para corregirlo sin volver a copiarlo; si la carga sale bien, la acción vuelve a la sección con el
// aviso.

export interface ImportSheetState {
  errors: string[];
  text: string;
  attempt: number;
}

const IDLE: ImportSheetState = { errors: [], text: "", attempt: 0 };

type Props = {
  id: string;
  competitionId: string;
  action: (state: ImportSheetState, form: FormData) => Promise<ImportSheetState>;
  labels: {
    title: string;
    help: string;
    sheet: string;
    submit: string;
    pending: string;
    blocked: string;
    /** Con {n}. */
    more: string;
  };
  open?: boolean;
};

export function ImportarHoja({ id, competitionId, action, labels, open = false }: Props) {
  const [state, submit, pending] = useSheetAction(action, IDLE);
  return (
    <details className="rounded-xl border border-borde p-4" open={open || state.attempt > 0}>
      <summary className="cursor-pointer font-semibold">{labels.title}</summary>
      <ActionForm key={state.attempt} action={submit} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="competitionId" value={competitionId} />
        <SheetHelp id={id}>{labels.help}</SheetHelp>
        <SheetField id={id} label={labels.sheet} autoComplete="off" defaultValue={state.text} />
        <SheetErrors errors={state.errors} labels={labels} />
        <SheetSubmit pending={pending} labels={labels} />
      </ActionForm>
    </details>
  );
}
