import type { listCreativeApprovals } from "@/modules/comms";
import {
  approvalStatusLabel,
  contractStatusLabel,
  type EventApprovalListRow,
  type listContracts,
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
import type { AvalKind } from "./kinds";

type RowsOf<Read extends (...args: never[]) => Promise<unknown[]>> = Awaited<ReturnType<Read>>;
export type FinancialAval = RowsOf<typeof pendingFinancialApprovals>[number];
export type SanctionAval = RowsOf<typeof listPendingSanctions>[number];
export type CandidacyAval = RowsOf<typeof pendingCandidacies>[number];
type ContractAval = RowsOf<typeof listContracts>[number];
type CreativeAval = RowsOf<typeof listCreativeApprovals>[number];

/** Una fila de la lista, venga del aval que venga; solo los de evento llevan semáforo. */
export type AvalRow = {
  kind: AvalKind;
  id: string;
  title: string;
  committee: string;
  /** «AAAA-MM-DD». */
  date: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "RETURNED";
  statusLabel: string;
  risk?: RiskLevel | null;
};

export const eventRow = (row: EventApprovalListRow): AvalRow => ({
  kind: "EVENT",
  id: row.id,
  title: row.title,
  committee: row.committeeName,
  date: row.eventOn,
  status: row.status,
  statusLabel: approvalStatusLabel(row.status),
  risk: row.riskLevel,
});

export const sanctionRow = (row: SanctionAval): AvalRow => ({
  kind: "SANCTION",
  id: row.id,
  title: `${row.personName} · ${row.kindLabel}`,
  committee: row.committeeName ?? "—",
  date: row.occurredOn,
  status: "PENDING",
  statusLabel: row.stateLabel,
});

export const candidacyRow = (row: CandidacyAval): AvalRow => ({
  kind: "CANDIDACY",
  id: row.id,
  title: `${row.personName} · ${row.roleLabel}`,
  committee: row.committeeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: boardApprovalLabel(row.status),
});

export const financialRow = (row: FinancialAval): AvalRow => ({
  kind: row.proposal.kind,
  id: row.id,
  title: proposalTitle(row.proposal),
  committee: row.committeeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: boardApprovalLabel(row.status),
});

export const contractRow = (row: ContractAval): AvalRow => ({
  kind: "CONTRACT",
  id: row.id,
  title: row.title,
  committee: row.scopeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: contractStatusLabel(row.status),
});

export const creativeRow = (row: CreativeAval): AvalRow => ({
  kind: "CREATIVE",
  id: row.id,
  title: row.title,
  committee: row.committeeName,
  date: todayKey(row.requestedAt),
  status: row.status,
  statusLabel: boardApprovalLabel(row.status),
});
