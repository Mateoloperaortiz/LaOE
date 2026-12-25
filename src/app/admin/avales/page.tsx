import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { type AdminAreaRoles, requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { decidesAs } from "@/app/_authz/seats";
import { personNames } from "@/app/_lib/person-names";
import { type SearchParams, single } from "@/app/_lib/search";
import { ContractDetails } from "@/app/_ui/ContractDetails";
import { CreativeDetails } from "@/app/_ui/CreativeDetails";
import { listCreativeApprovals } from "@/modules/comms";
import { findPublishedCrisisProtocol } from "@/modules/content";
import {
  byRisk,
  getEventApprovalDetail,
  listContracts,
  listEventApprovals,
  pendingBudgetApprovals,
  unpaidPurchases,
} from "@/modules/finance";
import {
  type BoardSeat,
  getGhReviewRubric,
  listPendingSanctions,
  pendingCandidacies,
} from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { SplitView } from "@/shared/ui/SplitView";
import { APPROVAL_PARAMS, type ApprovalKind } from "../_kit/approval-kinds";
import { ResultBanner } from "../_kit/ResultBanner";
import { ApprovalList } from "./_ui/ApprovalList";
import { ApprovalPanel } from "./_ui/ApprovalPanel";
import { Decision } from "./_ui/Decision";
import { EventDetail } from "./_ui/EventDetail";
import { FinancialDetail } from "./_ui/FinancialDetail";
import { CandidacyDetail, SanctionDetail } from "./_ui/GhDetails";
import {
  type ApprovalRow,
  candidacyRow,
  contractRow,
  creativeRow,
  eventRow,
  financialRow,
  sanctionRow,
} from "./_ui/rows";

// Los avales de la junta (ADR-195): cada cargo ve lo que le toca decidir y ADMIN ve todo sin
// decidir, porque no decide por la junta.

const [title] = tList("T-5083");
export const metadata: Metadata = { title };

const isPending = (row: { status: string }) => row.status === "PENDING";
const isDecided = (row: { status: string }) => !isPending(row);
const RECENT = 10;

/** Los avales que ve el actor, por tipo; lo de un cargo que no tiene no se consulta. */
async function loadApprovals(roles: AdminAreaRoles) {
  const sees = (...seats: BoardSeat[]) => roles.isAdmin || decidesAs(roles, ...seats);
  const [events, sanctions, candidacies, finance, unpaid, contracts, creatives] = await Promise.all(
    [
      sees("PRESIDENT") ? listEventApprovals({}) : [],
      sees("VP_GH") ? listPendingSanctions() : [],
      sees("VP_GH") ? pendingCandidacies() : [],
      sees("VP_FINANCE") ? pendingBudgetApprovals() : [],
      // Las compras aprobadas sin pago siguen apartando saldo y quien decide las puede anular (ADR-207).
      sees("VP_FINANCE") ? unpaidPurchases() : [],
      sees("VP_FINANCE", "PRESIDENT") ? listContracts({ pendingOnly: false }) : [],
      sees("VP_COMMUNICATIONS") ? listCreativeApprovals({ pendingOnly: false }) : [],
    ],
  );
  return {
    events,
    sanctions,
    candidacies,
    financial: [...finance, ...unpaid],
    contracts,
    creatives,
  };
}

type Approvals = Awaited<ReturnType<typeof loadApprovals>>;

/** Lo abierto (los eventos, del riesgo más alto al más bajo) y lo decidido hace poco. */
function splitRows(approvals: Approvals) {
  const openEvents = approvals.events
    .filter((row) => row.status === "PENDING" || row.status === "RETURNED")
    .sort(byRisk);
  const decidedEvents = approvals.events.filter(
    (row) => row.status === "APPROVED" || row.status === "REJECTED",
  );
  const financial = approvals.financial.map(financialRow);
  const contracts = approvals.contracts.map(contractRow);
  const creatives = approvals.creatives.map(creativeRow);
  return {
    hasOpenEvents: openEvents.length > 0,
    open: [
      ...approvals.sanctions.map(sanctionRow),
      ...approvals.candidacies.map(candidacyRow),
      ...financial.filter(isPending),
      ...contracts.filter(isPending),
      ...creatives.filter(isPending),
      ...openEvents.map(eventRow),
    ],
    recent: [
      ...financial.filter(isDecided),
      ...creatives.filter(isDecided).slice(0, RECENT),
      ...contracts.filter(isDecided).slice(0, RECENT),
      ...decidedEvents.slice(0, RECENT).map(eventRow),
    ],
  };
}

/** La ficha del aval que pide la dirección, si hay; quien no lo decide la ve sin botones. */
async function selectedApproval(
  approvals: Approvals,
  query: SearchParams,
  roles: AdminAreaRoles,
  notice: ReactNode,
) {
  const selected = <Row extends { id: string }>(rows: Row[], kind: ApprovalKind) =>
    rows.find((row) => row.id === single(query[APPROVAL_PARAMS[kind]]));

  const event = selected(approvals.events, "EVENT");
  if (event) {
    const [approval, protocol] = await Promise.all([
      getEventApprovalDetail(event.id),
      findPublishedCrisisProtocol(),
    ]);
    if (approval) {
      const names = await personNames([
        approval.requestedById,
        ...approval.entries.map((entry) => entry.authorId),
      ]);
      return (
        <EventDetail
          approval={approval}
          protocol={protocol}
          names={names}
          canDecide={decidesAs(roles, "PRESIDENT")}
          notice={notice}
        />
      );
    }
  }
  const creative = selected(approvals.creatives, "CREATIVE");
  if (creative) {
    return (
      <ApprovalPanel kind="CREATIVE" title={creative.title} notice={notice}>
        <CreativeDetails piece={creative} />
        {isPending(creative) && (
          <Decision
            kind="CREATIVE"
            id={creative.id}
            canDecide={decidesAs(roles, "VP_COMMUNICATIONS")}
            seat="VP_COMMUNICATIONS"
          />
        )}
      </ApprovalPanel>
    );
  }
  const contract = selected(approvals.contracts, "CONTRACT");
  if (contract) {
    return (
      <ApprovalPanel kind="CONTRACT" title={contract.title} notice={notice}>
        <ContractDetails row={contract} />
        {isPending(contract) &&
          (decidesAs(roles, "VP_FINANCE", "PRESIDENT") ? (
            <Decision kind="CONTRACT" id={contract.id} canDecide seat="PRESIDENT" />
          ) : (
            <p>{t("T-5176")}</p>
          ))}
      </ApprovalPanel>
    );
  }
  // Los cuatro tipos financieros comparten parámetro.
  const financial = selected(approvals.financial, "PURCHASE");
  if (financial) {
    const names = await personNames([financial.requestedById]);
    return (
      <FinancialDetail
        approval={financial}
        requestedBy={names.get(financial.requestedById ?? "")}
        canDecide={decidesAs(roles, "VP_FINANCE")}
        notice={notice}
      />
    );
  }
  const canDecide = decidesAs(roles, "VP_GH");
  const rubricFor = (kind: "CANDIDACY" | "SANCTION") =>
    canDecide ? getGhReviewRubric(roles.actor.personId, kind) : null;
  const candidacy = selected(approvals.candidacies, "CANDIDACY");
  if (candidacy) {
    const rubric = await rubricFor("CANDIDACY");
    return (
      <CandidacyDetail approval={candidacy} rubric={rubric} canDecide={canDecide} notice={notice} />
    );
  }
  const sanction = selected(approvals.sanctions, "SANCTION");
  if (sanction) {
    const rubric = await rubricFor("SANCTION");
    return (
      <SanctionDetail approval={sanction} rubric={rubric} canDecide={canDecide} notice={notice} />
    );
  }
  return null;
}

export default async function Page({ searchParams }: PageProps<"/admin/avales">) {
  const roles = await requireAdminAreaRoles("/admin/avales");
  if (!roles.isAdmin && roles.boardSeats.length === 0) redirect("/admin");
  const query = await searchParams;
  const approvals = await loadApprovals(roles);
  const { open, hasOpenEvents, recent } = splitRows(approvals);
  const isSelected = (row: ApprovalRow) => single(query[APPROVAL_PARAMS[row.kind]]) === row.id;
  const notice = <ResultBanner query={query} />;
  const detail = await selectedApproval(approvals, query, roles, notice);

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={title} description={hasOpenEvents ? t("T-5505") : undefined} />
      {(roles.isAdmin || decidesAs(roles, "VP_FINANCE")) && (
        <Link href="/app/macroeventos?revision=1" className="text-enlace underline self-start">
          {t("T-6042")}
        </Link>
      )}
      {detail ? null : notice}
      <SplitView
        narrow="list"
        className="admin-approvals"
        list={
          <div className="flex flex-col gap-6">
            <ApprovalList caption={t("T-5500")} rows={open} isSelected={isSelected} />
            {recent.length > 0 ? (
              <ApprovalList caption={tList("T-5086")[6]} rows={recent} isSelected={isSelected} />
            ) : null}
          </div>
        }
        detail={detail}
      />
    </div>
  );
}
