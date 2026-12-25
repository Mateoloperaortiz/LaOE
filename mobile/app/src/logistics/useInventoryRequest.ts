import { useMemo, useState } from "react";
import type { InventoryPanelData } from "@/shared/lib/mobile-logistics";
import { useSubmit } from "../controls";

export const purposes = ["COMMITTEE_EVENT", "MACROEVENT", "OTHER", "EXCEPTION"] as const;
type Purpose = (typeof purposes)[number];
export type InventoryRequest = ReturnType<typeof useInventoryRequest>;

/** La solicitud en curso. Vive aquí porque girar la tableta vuelve a montar sus paneles. */
export function useInventoryRequest(data: InventoryPanelData, reload: () => void) {
  const { send, busy, message } = useSubmit();
  const [start, setStart] = useState(data.startsAt);
  const [end, setEnd] = useState(data.endsAt);
  const [sourceId, setSourceId] = useState(data.sources[0]?.value ?? "");
  const source = data.sources.find((s) => s.value === sourceId);
  const [purpose, setPurpose] = useState<Purpose>(source?.macro ? "MACROEVENT" : "COMMITTEE_EVENT");
  const [eventId, setEventId] = useState("");
  const event = source?.events.find((e) => e.id === eventId);
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState(data.startsAt.slice(0, 10));
  const [endDate, setEndDate] = useState(data.endsAt.slice(0, 10));
  const [minutes, setMinutes] = useState("");
  const [support, setSupport] = useState("");
  const [reason, setReason] = useState("");
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const lines = Object.entries(amounts)
    .filter(([, quantity]) => quantity > 0)
    .map(([itemId, quantity]) => ({ itemId, quantity }));
  const total = lines.reduce((count, line) => count + line.quantity, 0);
  const found = useMemo(
    () =>
      data.items.filter((i) =>
        `${i.name} ${i.location} ${i.box}`
          .toLocaleLowerCase("es")
          .includes(filter.toLocaleLowerCase("es")),
      ),
    [data.items, filter],
  );
  const rangeEdited = start !== data.startsAt || end !== data.endsAt;
  const supported =
    purpose === "COMMITTEE_EVENT"
      ? !!event
      : title.trim().length >= 2 && support.trim().length >= 3;
  function eventDates() {
    if (purpose === "OTHER") return [data.startsAt.slice(0, 10), data.endsAt.slice(0, 10)];
    return [event?.eventOn ?? startDate, endDate];
  }
  return {
    busy,
    message,
    start,
    setStart,
    end,
    setEnd,
    source,
    chooseSource(value: string) {
      const macro = data.sources.find((s) => s.value === value)?.macro;
      setSourceId(value);
      setEventId("");
      setPurpose(macro ? "MACROEVENT" : "COMMITTEE_EVENT");
    },
    purpose,
    choosePurpose(value: Purpose) {
      setPurpose(value);
      setEventId("");
    },
    event,
    chooseEvent(id: string) {
      setEventId(id);
      const next = source?.events.find((e) => e.id === id);
      if (next) {
        setStartDate(next.eventOn);
        setEndDate(next.eventOn);
      }
    },
    title,
    setTitle,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    minutes,
    setMinutes,
    support,
    setSupport,
    reason,
    setReason,
    amounts,
    add: (itemId: string, delta: number, max: number) =>
      setAmounts((prev) => ({
        ...prev,
        [itemId]: Math.min(max, Math.max(0, (prev[itemId] ?? 0) + delta)),
      })),
    total,
    filter,
    search(value: string) {
      setFilter(value);
      setPage(0);
    },
    found,
    page,
    setPage,
    canSend: data.valid && !rangeEdited && total > 0 && minutes.trim().length >= 3 && supported,
    submit() {
      if (rangeEdited || !source) return;
      const [eventStartsOn, eventEndsOn] = eventDates();
      void send(
        "inventory.request",
        {
          source: source.value,
          purpose,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          requestKey: data.requestKey,
          title: event?.title ?? title,
          eventApprovalId: event?.id ?? "",
          eventStartsOn,
          eventEndsOn,
          minutes,
          supportingRecord: support,
          lateReason: reason,
          lines: JSON.stringify(lines),
        },
        reload,
      );
    },
  };
}
