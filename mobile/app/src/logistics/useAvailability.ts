import { useState } from "react";
import { isTabletDevice } from "../tabletDevice";
import { useSubmit } from "./controls";
import type { AvailabilityPanelData } from "./types";

export type AvailabilityState = ReturnType<typeof useAvailability>;
type Send = ReturnType<typeof useSubmit>["send"];

export function halfHours(start: number, end: number) {
  return Array.from({ length: (end - start) / 30 }, (_, i) => start + i * 30);
}

function useOwnSlots(data: AvailabilityPanelData, day: number, send: Send, reload: () => void) {
  const [slots, setSlots] = useState(() => new Set(data.slots));
  const [bulk, setBulk] = useState(false);
  const [start, setStart] = useState(data.startMinute);
  const [end, setEnd] = useState(data.endMinute);
  const sorted = Array.from(slots).sort((a, b) => a - b);
  function mark(changed: number[], on: (slot: number, before: Set<number>) => boolean) {
    setSlots((before) => {
      const next = new Set(before);
      for (const slot of changed)
        if (on(slot, before)) next.add(slot);
        else next.delete(slot);
      return next;
    });
  }
  return {
    slots,
    dirty: sorted.join(",") !== data.slots.join(","),
    bulk,
    toggleBulk: () => setBulk(!bulk),
    start,
    setStart,
    end,
    setEnd,
    toggle: (slot: number) => mark([slot], (_, before) => !before.has(slot)),
    markRange: (on: boolean) =>
      mark(
        halfHours(start, end).map((minute) => day * 48 + minute / 30),
        () => on,
      ),
    save: (id: "availability.save" | "availability.withdraw") =>
      void send(
        id,
        {
          termId: data.termId,
          pollId: data.pollId ?? "",
          revision: data.revision,
          slots: JSON.stringify([...slots]),
        },
        () => reload(),
      ),
  };
}

function usePollDraft(data: AvailabilityPanelData, send: Send, open: (path: string) => void) {
  const [visible, setVisible] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(data.today);
  const [dates, setDates] = useState<string[]>([]);
  const [from, setFrom] = useState(480);
  const [until, setUntil] = useState(1200);
  return {
    visible,
    toggle: () => setVisible(!visible),
    title,
    setTitle,
    date,
    setDate,
    dates,
    addDate: () => setDates([...dates, date].sort()),
    removeDate: (day: string) => setDates(dates.filter((v) => v !== day)),
    from,
    setFrom,
    until,
    setUntil,
    create() {
      if (!data.group) return;
      void send(
        "availability.create",
        {
          title,
          termId: data.termId,
          groupType: data.group.type,
          groupId: data.group.id,
          dates: JSON.stringify(dates),
          startMinute: String(from),
          endMinute: String(until),
        },
        open,
      );
    },
  };
}

/** Todo vive aquí y no en cada panel: girar la tableta los vuelve a montar en otra columna. */
export function useAvailability(
  data: AvailabilityPanelData,
  open: (path: string) => void,
  reload: () => void,
) {
  const { send, busy, message } = useSubmit();
  const [day, setDay] = useState(0);
  const [compare, setCompare] = useState(false);
  const [inspected, setInspected] = useState<number | null>(null);
  const [wide, setWide] = useState(false);
  const [allDays, setAllDays] = useState(isTabletDevice);
  const showAll = allDays && wide;
  return {
    busy,
    message,
    day,
    setDay,
    comparison: compare ? data.comparison : null,
    setCompare,
    inspected,
    setInspected,
    wide,
    setWide,
    showAll,
    toggleAll: () => setAllDays(!showAll),
    own: useOwnSlots(data, day, send, reload),
    poll: usePollDraft(data, send, open),
    closePoll: () => void send("availability.close", { pollId: data.pollId ?? "" }, reload),
  };
}
