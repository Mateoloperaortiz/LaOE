export { getInventoryContext } from "./domain/access";
export { adjustStockAs, createItemAs, INVENTORY_MODES, updateItemAs } from "./domain/catalog";
export {
  INVENTORY_INCIDENT_STATUSES,
  manageIncidentAs,
  recordIncidentAs,
  referIncidentAs,
} from "./domain/incidents";
export {
  decideLoanApprovalAs,
  type LoanApprovalView,
  listLoanApprovals,
  loanEnd,
  remainingLoanLines,
  requestLoanApprovalAs,
} from "./domain/loan-approvals";
export { checkoutAs, returnAs, writeOffAs } from "./domain/movements";
export { collectOwnInventoryData } from "./domain/own-data";
export {
  getIncidentForReview,
  listIncidents,
  listMyLiveReservations,
  listReservations,
  readCatalog,
} from "./domain/reads";
export { cancelReservationAs, reserveAs, setReservationGrantAs } from "./domain/reservations";
export {
  addSpaceAs,
  cancelSpaceAs,
  decideSpaceAs,
  requestSpaceAs,
  revokeSpaceAs,
  SPACE_BOOKING_RELEASES,
  type SpaceBookingView,
  type SpaceCatalogView,
  setSpaceActiveAs,
  spaceBookingsFor,
  spaceCatalogFor,
  withdrawSpaceAs,
} from "./domain/spaces";
export { getAvailability } from "./domain/stock";
export {
  INVENTORY_SOURCE_KINDS,
  type InventoryContext,
  type InventoryIncidentView,
  type InventoryItemView,
  type InventoryReservationView,
  type InventorySourceKind,
  isLiveReservation,
  LOAN_PURPOSES,
} from "./domain/types";
