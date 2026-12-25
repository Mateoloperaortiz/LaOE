export const INVENTORY_MODES = ["UNIT", "QUANTITY"] as const;
type InventoryMode = (typeof INVENTORY_MODES)[number];
export const INVENTORY_SOURCE_KINDS = ["COMMITTEE_ASSIGNMENT", "MACROEVENT_APPOINTMENT"] as const;
export type InventorySourceKind = (typeof INVENTORY_SOURCE_KINDS)[number];
export const LOAN_PURPOSES = ["COMMITTEE_EVENT", "MACROEVENT", "OTHER", "EXCEPTION"] as const;
export type LoanPurpose = (typeof LOAN_PURPOSES)[number];
interface InventoryUnitView {
  id: string;
  barcode: string;
  state: "AVAILABLE" | "QUARANTINED" | "LOST";
}
export interface InventoryItemView {
  id: string;
  name: string;
  code: string;
  barcode: string;
  mode: InventoryMode;
  total: number;
  quarantined: number;
  location: string;
  box: string;
  active: boolean;
  units: InventoryUnitView[];
}
interface InventorySourceView {
  id: string;
  kind: InventorySourceKind;
  personId: string;
  termId: string;
  committeeId: string | null;
  editionId: string | null;
  label: string;
  live: boolean;
  granted: boolean;
}
export interface InventoryContext {
  canManage: boolean;
  /** Por qué administra (ADR-193): la VP, o la Presidencia porque no hay VP activa. */
  managerRole: "VP" | "PRESIDENCY" | null;
  canOperate: boolean;
  isCml: boolean;
  canReserve: boolean;
  termId: string | null;
  sources: InventorySourceView[];
}
interface ReservationLineView {
  id: string;
  itemId: string;
  itemName: string;
  barcode: string;
  mode: InventoryMode;
  quantity: number;
  outstanding: number;
  returned: number;
  units: InventoryUnitView[];
}
export interface InventoryReservationView {
  id: string;
  requesterId: string;
  requesterName: string;
  scopeLabel: string;
  committeeId: string | null;
  editionId: string | null;
  startsAt: Date;
  endsAt: Date;
  status: "CONFIRMED" | "OUT" | "RETURNED" | "CANCELLED";
  collectorId: string;
  collectorName: string;
  canCancel: boolean;
  overdue: boolean;
  conflicted: boolean;
  lines: ReservationLineView[];
}
/** Los estados en que una reserva todavía aparta material: confirmada o en préstamo. */
export const LIVE_RESERVATION_STATUSES = ["CONFIRMED", "OUT"] as const;
export function isLiveReservation<T extends Pick<InventoryReservationView, "status">>(
  row: T,
): row is T & { status: (typeof LIVE_RESERVATION_STATUSES)[number] } {
  return LIVE_RESERVATION_STATUSES.some((status) => status === row.status);
}
export interface InventoryIncidentView {
  id: string;
  reservationId: string;
  personId: string;
  personName: string;
  scopeLabel: string;
  note: string;
  management: string;
  status: "OPEN" | "RESOLVED" | "REFERRED";
  createdAt: Date;
  referredAt: Date | null;
}
