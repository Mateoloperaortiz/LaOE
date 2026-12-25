"use client";

import { useState } from "react";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { RequiredOptions } from "./RequiredOptions";

type Props = {
  committees: { id: string; name: string }[];
  events: {
    id: string;
    committeeId: string;
    label: string;
    lines: { id: string; label: string }[];
  }[];
  labels: [string, string, string];
  selected: { committee: string; event: string; line: string };
  empty: string;
};

export function QuotePicker({ committees, events, labels, selected, empty }: Props) {
  const [committee, setCommittee] = useState(
    selected.committee || (committees.length === 1 ? committees[0]?.id : "") || "",
  );
  const [event, setEvent] = useState(selected.event);
  const selectedEvents = events.filter((row) => row.committeeId === committee);
  const current = selectedEvents.find((row) => row.id === event);
  return (
    <>
      <Campo id="committeeId" label={labels[0]}>
        <select
          id="committeeId"
          name="committeeId"
          className={inputClass}
          required
          value={committee}
          onChange={(ev) => {
            setCommittee(ev.target.value);
            setEvent("");
          }}
        >
          <RequiredOptions rows={committees.map(({ id, name }) => ({ id, label: name }))} />
        </select>
      </Campo>
      <Campo id="eventId" label={labels[1]}>
        <select
          id="eventId"
          name="eventId"
          required
          className={inputClass}
          value={current?.id ?? ""}
          onChange={(ev) => setEvent(ev.target.value)}
          disabled={!committee}
        >
          <RequiredOptions rows={selectedEvents} />
        </select>
      </Campo>
      <Campo id="lineId" label={labels[2]}>
        <select
          id="lineId"
          name="lineId"
          required
          className={inputClass}
          key={current?.id ?? ""}
          defaultValue={current?.id === selected.event ? selected.line : ""}
          disabled={!current}
        >
          <RequiredOptions rows={current?.lines ?? []} />
        </select>
      </Campo>
      {committee && selectedEvents.length === 0 ? (
        <p className="text-sm text-tinta-suave">{empty}</p>
      ) : null}
    </>
  );
}
