import type { CreativeApprovalView } from "@/modules/comms";
import {
  approvalStatusLabel,
  type ContractView,
  contractStatusLabel,
  type EventApprovalListRow,
  type pendingFinancialApprovals,
  proposalTitle,
  type RiskLevel,
} from "@/modules/finance";
import {
  boardApprovalLabel,
  type listPendingSanctions,
  type pendingCandidacies,
} from "@/modules/people";
import { todayKey } from "@/shared/lib/dates";
import type { ApprovalKind } from "./kinds";

export type FinancialApproval = Awaited<ReturnType<typeof pendingFinancialApprovals>>[number];
export type SanctionApproval = Awaited<ReturnType<typeof listPendingSanctions>>[number];
export type CandidacyApproval = Awaited<ReturnType<typeof pendingCandidacies>>[number];

/** Una fila de la lista, venga del aval que venga; solo los de evento llevan semáforo. */
export type ApprovalRow = {
  kind: ApprovalKind;
  id: string;
  title: string;
  committee: string;
  /** «AAAA-MM-DD». */
  date: string;
  status: EventApprovalListRow["status"];
  statusLabel: string;
  risk?: RiskLevel | null;
};

export const eventRow = (row: EventApprovalListRow): ApprovalRow => ({
  kind: "EVENT",
  id: row.id,
  title: row.title,
  committee: row.committeeName,
  date: row.eventOn,
  status: row.status,
  statusLabel: approvalStatusLabel(row.status),
  risk: row.riskLevel,
});

export const sanctionRow = (row: SanctionApproval): ApprovalRow => ({
  kind: "SANCTION",
  id: row.id,
  title: `${row.personName} · ${row.kindLabel}`,
  committee: row.committeeName ?? "—",
  date: row.occurredOn,
  status: "PENDING",
  statusLabel: row.stateLabel,
});

/** Los que decide un cargo de la junta por `board_approval`. */
const boardRow = (
  kind: ApprovalKind,
  title: string,
  row: Pick<CandidacyApproval, "id" | "committeeName" | "requestedAt" | "status">,
): ApprovalRow => ({
  kind,
  id: row.id,
  title,
  committee: row.committeeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: boardApprovalLabel(row.status),
});

export const candidacyRow = (row: CandidacyApproval) =>
  boardRow("CANDIDACY", `${row.personName} · ${row.roleLabel}`, row);

export const financialRow = (row: FinancialApproval) =>
  boardRow(row.proposal.kind, proposalTitle(row.proposal), row);

export const creativeRow = (row: CreativeApprovalView) => boardRow("CREATIVE", row.title, row);

export const contractRow = (row: ContractView): ApprovalRow => ({
  kind: "CONTRACT",
  id: row.id,
  title: row.title,
  committee: row.scopeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: contractStatusLabel(row.status),
});
