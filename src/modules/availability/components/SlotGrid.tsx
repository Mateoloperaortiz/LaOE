"use client";

import { type ComponentProps, type KeyboardEvent, useId, useRef, useState } from "react";
import { t } from "@/shared/copy/client";
import { CheckIcon } from "@/shared/ui/icons/CheckIcon";
import { minuteOf, minutesBetween, SLOTS_PER_DAY, timeLabel, withSlots } from "../slots";
import styles from "./availability.module.css";

export interface GridWindow {
  days: string[];
  startMinute: number;
  endMinute: number;
}

export type DaySelection = { day: number; setDay: (day: number) => void };

type Props = GridWindow & {
  label: string;
  daySelection?: DaySelection;
  selected: number[];
  disabled?: boolean;
  counts?: number[];
  total?: number;
  onChange?: (slots: number[]) => void;
  onInspect?: (slot: number) => void;
};

/** Cuántos bloques mueve el foco cada flecha: media hora arriba o abajo, un día a los lados. */
const ARROW_STEPS: Record<string, number> = {
  ArrowDown: 1,
  ArrowUp: -1,
  ArrowRight: SLOTS_PER_DAY,
  ArrowLeft: -SLOTS_PER_DAY,
};

type Painting = {
  selected: number[];
  disabled: boolean | undefined;
  onChange: Props["onChange"] | undefined;
  onInspect: Props["onInspect"] | undefined;
};

/** Marcar bloques: arrastrando con el mouse pinta el rectángulo; con toque o teclado, de a uno. */
function usePainting({ selected, disabled, onChange, onInspect }: Painting) {
  const drag = useRef<{ start: number; adding: boolean; base: number[] } | null>(null);
  // El clic que sigue a un arrastre ya quedó pintado: no se vuelve a contar.
  const mouseClick = useRef(false);

  function paint(slot: number) {
    const gesture = drag.current;
    if (!gesture || !onChange || disabled) return;
    const { start, base, adding } = gesture;
    const between = (a: number, b: number) =>
      Array.from({ length: Math.abs(a - b) + 1 }, (_, index) => Math.min(a, b) + index);
    const days = between(Math.floor(start / SLOTS_PER_DAY), Math.floor(slot / SLOTS_PER_DAY));
    const times = between(start % SLOTS_PER_DAY, slot % SLOTS_PER_DAY);
    const area = days.flatMap((day) => times.map((time) => day * SLOTS_PER_DAY + time));
    onChange(withSlots(base, area, adding));
  }

  return (slot: number, marked: boolean): ComponentProps<"button"> => ({
    onPointerDown: (event) => {
      mouseClick.current = false;
      if (event.pointerType !== "mouse" || event.button !== 0 || !onChange || disabled) return;
      mouseClick.current = true;
      drag.current = { start: slot, adding: !marked, base: selected };
      paint(slot);
    },
    onPointerEnter: (event) => {
      if (event.buttons === 1) paint(slot);
      else drag.current = null;
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
      mouseClick.current = false;
    },
    onClick: (event) => {
      if (onInspect) return onInspect(slot);
      if (event.detail > 0 && mouseClick.current) {
        mouseClick.current = false;
        return;
      }
      onChange?.(withSlots(selected, [slot], !marked));
    },
  });
}

export function SlotGrid({
  days,
  daySelection,
  startMinute,
  endMinute,
  label,
  selected,
  disabled,
  counts,
  total = 0,
  onChange,
  onInspect,
}: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [localDay, setLocalDay] = useState(0);
  const { day, setDay } = daySelection ?? { day: localDay, setDay: setLocalDay };
  const [focused, setFocused] = useState(startMinute / 30);
  const painting = usePainting({ selected, disabled, onChange, onInspect });
  const selectedSet = new Set(selected);
  const rows = minutesBetween(startMinute, endMinute).slice(0, -1);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, slot: number) {
    const delta = ARROW_STEPS[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    const next = slot + delta;
    const time = next % SLOTS_PER_DAY;
    if (next < 0 || next >= days.length * SLOTS_PER_DAY) return;
    if (time < startMinute / 30 || time >= endMinute / 30) return;
    setFocused(next);
    setDay(Math.floor(next / SLOTS_PER_DAY));
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLButtonElement>(`button[data-slot="${next}"]`)?.focus(),
    );
  }

  return (
    <div ref={root} className={styles.gridRoot}>
      <div className={styles.dayPicker}>
        <label htmlFor={`${id}-day`}>{t("T-4656")}</label>
        <select
          id={`${id}-day`}
          value={day}
          onChange={(event) => {
            const value = Number(event.target.value);
            setDay(value);
            setFocused(value * SLOTS_PER_DAY + startMinute / 30);
          }}
        >
          {days.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.gridScroll}>
        <table className={styles.grid} aria-label={label}>
          <thead>
            <tr>
              <th scope="col">{t("T-4674")}</th>
              {days.map((name, index) => (
                <th key={name} scope="col" data-visible={index === day}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((minute) => (
              <tr key={minute}>
                <th scope="row">{timeLabel(minute)}</th>
                {days.map((name, index) => {
                  const slot = index * SLOTS_PER_DAY + minute / 30;
                  const marked = selectedSet.has(slot);
                  return (
                    <td key={name} data-visible={index === day}>
                      <SlotButton
                        block={slot}
                        day={name}
                        marked={marked}
                        count={counts?.[slot]}
                        total={total}
                        disabled={disabled}
                        tabIndex={day * SLOTS_PER_DAY + (focused % SLOTS_PER_DAY) === slot ? 0 : -1}
                        onFocus={() => {
                          setFocused(slot);
                          setDay(index);
                        }}
                        onKeyDown={(event) => navigate(event, slot)}
                        {...painting(slot, marked)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** De 0 a 3, cuánto se pinta un bloque según la parte del grupo que puede. */
function intensityOf(count: number, total: number): number {
  if (count === 0) return 0;
  if (count === total) return 3;
  return count / Math.max(total, 1) >= 0.5 ? 2 : 1;
}

/** Un bloque: con `count`, cuántas personas pueden; sin él, si está marcado. */
function SlotButton({
  block,
  day,
  marked,
  count,
  total,
  disabled,
  ...props
}: ComponentProps<"button"> & {
  block: number;
  day: string;
  marked: boolean;
  count: number | undefined;
  total: number;
}) {
  const minute = minuteOf(block);
  return (
    <button
      type="button"
      data-slot={block}
      data-intensity={count === undefined ? (marked ? 3 : 0) : intensityOf(count, total)}
      aria-pressed={marked}
      disabled={disabled}
      aria-label={t("T-4622", {
        día: day,
        inicio: timeLabel(minute),
        fin: timeLabel(minute + 30),
        estado:
          count === undefined ? t(marked ? "T-4620" : "T-4621") : t("T-4618", { n: count, total }),
      })}
      {...props}
    >
      {count !== undefined ? (
        <span>{count}</span>
      ) : marked ? (
        <CheckIcon size={16} />
      ) : (
        <span aria-hidden="true" className={styles.emptySlot} />
      )}
    </button>
  );
}
