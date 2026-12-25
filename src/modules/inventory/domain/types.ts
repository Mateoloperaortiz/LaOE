import type { LogisticsSourceView, SeatAuthority } from "@/modules/people";
import type {
  inventoryIncident,
  inventoryItem,
  inventoryReservation,
  inventoryUnit,
} from "../schema";

/** De dónde sale el permiso para pedir: la Logística de un comité o la de un macroevento. */
export const INVENTORY_SOURCE_KINDS = [
  "COMMITTEE_ASSIGNMENT",
  "MACROEVENT_APPOINTMENT",
] as const satisfies readonly LogisticsSourceView["kind"][];
export type InventorySourceKind = (typeof INVENTORY_SOURCE_KINDS)[number];

export const LOAN_PURPOSES = ["COMMITTEE_EVENT", "MACROEVENT", "OTHER", "EXCEPTION"] as const;
export type LoanPurpose = (typeof LOAN_PURPOSES)[number];

type Item = typeof inventoryItem.$inferSelect;
type Reservation = typeof inventoryReservation.$inferSelect;
type Incident = typeof inventoryIncident.$inferSelect;
type InventoryUnitView = Pick<typeof inventoryUnit.$inferSelect, "id" | "barcode" | "state">;

export interface InventoryItemView extends Omit<Item, "active" | "createdAt" | "updatedAt"> {
  active: boolean;
  units: InventoryUnitView[];
}
export interface InventoryContext {
  canManage: boolean;
  /** Quién administra (ADR-193): la VP administrativa o, si no hay una activa, la Presidencia (Regl. art. 54). */
  managerRole: SeatAuthority | null;
  canOperate: boolean;
  canReserve: boolean;
  termId: string | null;
  sources: Array<LogisticsSourceView & { granted: boolean }>;
}
interface ReservationLineView extends Pick<InventoryItemView, "barcode" | "mode" | "units"> {
  id: string;
  itemId: string;
  itemName: string;
  quantity: number;
  outstanding: number;
  returned: number;
}
export interface InventoryReservationView
  extends Pick<
    Reservation,
    | "id"
    | "requesterId"
    | "requesterName"
    | "scopeLabel"
    | "committeeId"
    | "editionId"
    | "startsAt"
    | "endsAt"
    | "status"
    | "collectorId"
    | "collectorName"
  > {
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
export interface InventoryIncidentView
  extends Pick<
    Incident,
    | "id"
    | "reservationId"
    | "personId"
    | "note"
    | "management"
    | "status"
    | "createdAt"
    | "referredAt"
  > {
  personName: string;
  scopeLabel: string;
}
