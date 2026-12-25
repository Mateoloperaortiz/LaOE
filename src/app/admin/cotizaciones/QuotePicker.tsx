"use client";

import { useState } from "react";
import { RequiredSelect } from "@/app/admin/_kit/RequiredSelect";
import type { FilterOption } from "@/shared/admin-kit/types";

type Props = {
  committees: FilterOption[];
  events: (FilterOption & { committeeId: string; lines: FilterOption[] })[];
  labels: [string, string, string];
  selected: { committee: string; event: string; line: string };
  empty: string;
};

export function QuotePicker({ committees, events, labels, selected, empty }: Props) {
  const [committee, setCommittee] = useState(
    selected.committee || (committees.length === 1 ? committees[0]?.value : "") || "",
  );
  const [event, setEvent] = useState(selected.event);
  const selectedEvents = events.filter((row) => row.committeeId === committee);
  const current = selectedEvents.find((row) => row.value === event);
  return (
    <>
      <RequiredSelect
        id="committeeId"
        label={labels[0]}
        options={committees}
        value={committee}
        onChange={(ev) => {
          setCommittee(ev.target.value);
          setEvent("");
        }}
      />
      <RequiredSelect
        id="eventId"
        label={labels[1]}
        options={selectedEvents}
        value={current?.value ?? ""}
        onChange={(ev) => setEvent(ev.target.value)}
        disabled={!committee}
      />
      <RequiredSelect
        key={current?.value ?? ""}
        id="lineId"
        label={labels[2]}
        options={current?.lines ?? []}
        defaultValue={current?.value === selected.event ? selected.line : ""}
        disabled={!current}
      />
      {committee && selectedEvents.length === 0 ? (
        <p className="text-sm text-tinta-suave">{empty}</p>
      ) : null}
    </>
  );
}
