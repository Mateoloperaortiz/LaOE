export const CALL_SELECTIONS = ["FIRST_COME", "MANUAL"] as const;
export const CALL_STATUSES = ["DRAFT", "OPEN", "CLOSED"] as const;
export const CALL_ENTRY_STATUSES = ["APPLIED", "ACCEPTED", "WAITLISTED", "REJECTED"] as const;

type CallSelection = (typeof CALL_SELECTIONS)[number];
type CallStatus = (typeof CALL_STATUSES)[number];
export type CallEntryStatus = (typeof CALL_ENTRY_STATUSES)[number];

interface CallWindow {
  status: CallStatus;
  opensAt: Date;
  closesAt: Date;
}

export function isCallOpen(call: CallWindow, now = new Date()): boolean {
  return call.status === "OPEN" && now >= call.opensAt && now < call.closesAt;
}

export function initialEntryStatus(
  selection: CallSelection,
  capacity: number | null,
  accepted: number,
): CallEntryStatus {
  if (selection === "MANUAL") {
    return "APPLIED";
  }
  return hasRoom(capacity, accepted) ? "ACCEPTED" : "WAITLISTED";
}

/** Sin cupo fijo siempre hay lugar. */
export function hasRoom(capacity: number | null, accepted: number): boolean {
  return capacity === null || accepted < capacity;
}
