"use client";

import type { Day } from "@/modules/competition";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy/client";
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
};

export function ImportDay({ competitionId, day, action }: Props) {
  const [state, submit, pending] = useSheetAction(action, IMPORT_DAY_IDLE, (payload) => ({
    warnings: [],
    minutes: formRaw(payload, "plannedMinutes"),
  }));
  const [sheetLabel, minutesLabel] = tList("T-2904");
  const id = `importar-${day}`;
  return (
    <details className="rounded-xl border border-borde p-4" open={state.attempt > 0}>
      <summary className="cursor-pointer font-semibold">{t("T-2902", { dia: day })}</summary>
      <ActionForm key={state.attempt} action={submit} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="competitionId" value={competitionId} />
        <input type="hidden" name="day" value={String(day)} />
        <SheetHelp id={id}>{t("T-2903")}</SheetHelp>
        <SheetField id={id} label={sheetLabel} defaultValue={state.text} />
        <label htmlFor={`${id}-minutos`} className="flex flex-col gap-1 self-start">
          <span className="font-semibold">{minutesLabel}</span>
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
        <SheetErrors errors={state.errors} />
        {state.warnings.length > 0 ? (
          <div role="alert" className="flex flex-col gap-2">
            <p className="font-semibold">{t("T-2925")}</p>
            <Issues items={state.warnings} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="confirmWarnings" className="size-5" />
              <span>{t("T-2907")}</span>
            </label>
          </div>
        ) : null}
        <SheetSubmit
          pending={pending}
          label={t("T-2905", { dia: day })}
          pendingLabel={t("T-2906")}
        />
      </ActionForm>
    </details>
  );
}
