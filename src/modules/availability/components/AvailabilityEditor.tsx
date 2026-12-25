"use client";

import { useId, useState } from "react";
import type { AvailabilitySaveState } from "@/modules/availability";
import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { minutesBetween, SLOTS_PER_DAY, withSlots } from "../slots";
import styles from "./availability.module.css";
import { type DaySelection, type GridWindow, SlotGrid } from "./SlotGrid";
import { TimeSelect } from "./TimeSelect";

export function AvailabilityEditor({
  title,
  termId,
  pollId,
  own,
  closed = false,
  days,
  startMinute,
  endMinute,
  saveAction,
}: GridWindow & {
  title: string;
  termId: string;
  pollId?: string;
  own: { slots: number[]; revision: string } | null;
  closed?: boolean;
  saveAction: (previous: AvailabilitySaveState, data: FormData) => Promise<AvailabilitySaveState>;
}) {
  const id = useId();
  const [selected, setSelected] = useState(own?.slots ?? []);
  const [day, setDay] = useState(0);
  const daySelection = { day, setDay };
  const [state, action, pending] = useGuardedActionState<AvailabilitySaveState>(
    async (previous, data) => {
      const result = await saveAction(previous, data);
      if (result.status === "done") setSelected(result.slots);
      return result;
    },
    { status: "idle", revision: own?.revision ?? 0, slots: own?.slots ?? [] },
    ({ previous, message }) => ({ ...previous, status: "error", message }),
  );
  const dirty = selected.join(",") !== state.slots.join(",");

  return (
    <section aria-labelledby={`${id}-title`} className={styles.section}>
      <div>
        <h2 id={`${id}-title`}>{title}</h2>
        <p className={styles.meta}>{t("T-4605")}</p>
      </div>
      <ActionForm
        className={styles.editor}
        action={action}
        onSubmit={(event) => {
          const submitter = event.nativeEvent.submitter;
          if (
            submitter instanceof HTMLButtonElement &&
            submitter.value === "withdraw" &&
            !window.confirm(t("T-4665"))
          )
            event.preventDefault();
        }}
      >
        <input type="hidden" name="termId" value={termId} />
        {pollId ? <input type="hidden" name="pollId" value={pollId} /> : null}
        <input type="hidden" name="revision" value={state.revision} />
        <input type="hidden" name="slots" value={JSON.stringify(selected)} />
        {closed ? (
          <p className={styles.meta}>{t("T-4637")}</p>
        ) : (
          <>
            <RangeEditor
              id={id}
              days={days}
              startMinute={startMinute}
              endMinute={endMinute}
              daySelection={daySelection}
              disabled={pending}
              onApply={(slots, add) => setSelected(withSlots(selected, slots, add))}
            />
            <p className={styles.meta}>{t("T-4623")}</p>
          </>
        )}
        <SlotGrid
          days={days}
          daySelection={daySelection}
          startMinute={startMinute}
          endMinute={endMinute}
          label={title}
          selected={selected}
          onChange={setSelected}
          disabled={pending || closed}
        />
        <div className={styles.toolbar}>
          {!closed ? (
            <button
              type="submit"
              name="intent"
              value="save"
              className="boton-primario"
              disabled={pending}
            >
              {t(pending ? "T-4625" : "T-4606")}
            </button>
          ) : null}
          {state.revision !== 0 ? (
            <button
              type="submit"
              name="intent"
              value="withdraw"
              className="boton-secundario"
              disabled={pending}
            >
              {t("T-4642")}
            </button>
          ) : null}
          <span className={styles.meta}>{t("T-4675", { n: selected.length })}</span>
        </div>
        <SaveStatus state={state} dirty={dirty} />
      </ActionForm>
    </section>
  );
}

function SaveStatus({ state, dirty }: { state: AvailabilitySaveState; dirty: boolean }) {
  return (
    <>
      <div className={styles.status} aria-live="polite">
        {dirty ? (
          <p>{t("T-4624")}</p>
        ) : state.status !== "error" ? (
          <p>{state.message ?? (state.revision === 0 ? t("T-4616") : t("T-4662"))}</p>
        ) : null}
      </div>
      {state.status === "error" ? (
        <p role="alert" className={styles.error}>
          {state.message}{" "}
          <button className="underline" type="button" onClick={() => window.location.reload()}>
            {t("T-4673")}
          </button>
        </p>
      ) : null}
    </>
  );
}

/** Marcar o borrar de una vez un tramo del día, sin recorrer la cuadrícula. */
function RangeEditor({
  id,
  days,
  startMinute,
  endMinute,
  daySelection: { day, setDay },
  disabled,
  onApply,
}: GridWindow & {
  id: string;
  daySelection: DaySelection;
  disabled: boolean;
  onApply: (slots: number[], add: boolean) => void;
}) {
  const [start, setStart] = useState(startMinute);
  const [end, setEnd] = useState(Math.min(endMinute, startMinute + 60));
  const minutes = minutesBetween(startMinute, endMinute);
  const slots = minutes
    .filter((minute) => minute >= start && minute < end)
    .map((minute) => day * SLOTS_PER_DAY + minute / 30);
  return (
    <details className={styles.range}>
      <summary>{t("T-4655")}</summary>
      <fieldset disabled={disabled} className={styles.toolbar}>
        <label htmlFor={`${id}-range-day`}>
          {t("T-4656")}
          <select
            id={`${id}-range-day`}
            value={day}
            onChange={(event) => setDay(Number(event.target.value))}
          >
            {days.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <TimeSelect
          id={`${id}-start`}
          label={t("T-4632")}
          minutes={minutes.slice(0, -1)}
          value={start}
          onChange={setStart}
        />
        <TimeSelect
          id={`${id}-end`}
          label={t("T-4633")}
          minutes={minutes.slice(1)}
          value={end}
          onChange={setEnd}
        />
        <button
          className="boton-secundario"
          type="button"
          disabled={start >= end}
          onClick={() => onApply(slots, true)}
        >
          {t("T-4657")}
        </button>
        <button
          className="boton-secundario"
          type="button"
          disabled={start >= end}
          onClick={() => onApply(slots, false)}
        >
          {t("T-4658")}
        </button>
      </fieldset>
    </details>
  );
}
