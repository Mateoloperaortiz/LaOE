"use client";

import type { Day } from "@/modules/competition";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
import {
  Issues,
  SheetErrors,
  SheetField,
  SheetHelp,
  SheetSubmit,
  useSheetAction,
} from "./SheetFields";

// Importar una jornada pegando la hoja de rotaciones de la OE (ADR-094). Con errores o advertencias, lo
// pegado se conserva para corregirlo o confirmarlo.

export interface ImportDayState {
  errors: string[];
  warnings: string[];
  text: string;
  minutes: string;
  attempt: number;
}

const IMPORT_DAY_IDLE: ImportDayState = {
  errors: [],
  warnings: [],
  text: "",
  minutes: "",
  attempt: 0,
};

type Props = {
  competitionId: string;
  day: Day;
  action: (state: ImportDayState, form: FormData) => Promise<ImportDayState>;
  labels: {
    title: string;
    help: string;
    sheet: string;
    minutes: string;
    submit: string;
    pending: string;
    confirm: string;
    blocked: string;
    warned: string;
    /** Con {n}. */
    more: string;
  };
};

export function ImportDay({ competitionId, day, action, labels }: Props) {
  const [state, submit, pending] = useSheetAction(action, IMPORT_DAY_IDLE, (payload) => ({
    warnings: [],
    minutes: formRaw(payload, "plannedMinutes"),
  }));
  const id = `importar-${day}`;
  return (
    <details className="rounded-xl border border-borde p-4" open={state.attempt > 0}>
      <summary className="cursor-pointer font-semibold">{labels.title}</summary>
      <ActionForm key={state.attempt} action={submit} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="competitionId" value={competitionId} />
        <input type="hidden" name="day" value={String(day)} />
        <SheetHelp id={id}>{labels.help}</SheetHelp>
        <SheetField id={id} label={labels.sheet} defaultValue={state.text} />
        <label htmlFor={`${id}-minutos`} className="flex flex-col gap-1 self-start">
          <span className="font-semibold">{labels.minutes}</span>
          <input
            id={`${id}-minutos`}
            name="plannedMinutes"
            type="number"
            min={1}
            max={240}
            required
            defaultValue={state.minutes}
            className={`${adminFieldClass} w-28`}
          />
        </label>
        <SheetErrors errors={state.errors} labels={labels} />
        {state.warnings.length > 0 ? (
          <div role="alert" className="flex flex-col gap-2">
            <p className="font-semibold">{labels.warned}</p>
            <Issues items={state.warnings} more={labels.more} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="confirmWarnings" className="size-5" />
              <span>{labels.confirm}</span>
            </label>
          </div>
        ) : null}
        <SheetSubmit pending={pending} labels={labels} />
      </ActionForm>
    </details>
  );
}
