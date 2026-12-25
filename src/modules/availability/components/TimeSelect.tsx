"use client";

import { timeLabel } from "../slots";

export function TimeSelect({
  id,
  name,
  label,
  minutes,
  value,
  onChange,
}: {
  id: string;
  name?: string;
  label: string;
  minutes: number[];
  value: number;
  onChange: (minute: number) => void;
}) {
  return (
    <label htmlFor={id}>
      {label}
      <select
        id={id}
        name={name}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {minutes.map((minute) => (
          <option key={minute} value={minute}>
            {timeLabel(minute)}
          </option>
        ))}
      </select>
    </label>
  );
}
