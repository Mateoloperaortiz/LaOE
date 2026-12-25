import type { CreativeApprovalView } from "@/modules/comms";
import {
  type BudgetApprovalView,
  type ContractView,
  contractStatusLabel,
  type EventApprovalListRow,
  eventApprovalStatusLabel,
  proposalTitle,
  type RiskLevel,
} from "@/modules/finance";
import {
  boardApprovalLabel,
  type CandidacyApprovalView,
  type SanctionListRow,
} from "@/modules/people";
import { todayKey } from "@/shared/lib/dates";
import type { ApprovalKind } from "../../_kit/approval-kinds";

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
  statusLabel: eventApprovalStatusLabel(row.status),
  risk: row.riskLevel,
});

export const sanctionRow = (row: SanctionListRow): ApprovalRow => ({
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
  row: Pick<CandidacyApprovalView, "id" | "committeeName" | "requestedAt" | "status">,
): ApprovalRow => ({
  kind,
  id: row.id,
  title,
  committee: row.committeeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: boardApprovalLabel(row.status),
});

export const candidacyRow = (row: CandidacyApprovalView) =>
  boardRow("CANDIDACY", `${row.personName} · ${row.roleLabel}`, row);

export const financialRow = (row: BudgetApprovalView) =>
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
