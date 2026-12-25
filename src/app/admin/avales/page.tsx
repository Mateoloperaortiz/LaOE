import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { type AdminAreaRoles, requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { type SearchParams, single } from "@/app/_lib/search";
import { listCreativeApprovals } from "@/modules/comms";
import { findPublishedCrisisProtocol } from "@/modules/content";
import {
  byRisk,
  getEventApprovalDetail,
  listContracts,
  listEventApprovals,
  pendingFinancialApprovals,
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
import { ContractDetails } from "../_kit/ContractDetails";
import { CreativeDetails } from "../_kit/CreativeDetails";
import { personNames } from "../_kit/person-names";
import { SavedBanner } from "../_kit/SavedBanner";
import { decidesAs } from "../_kit/seats";
import { AvalList } from "./_ui/AvalList";
import { AvalPanel } from "./_ui/AvalPanel";
import { Decision } from "./_ui/Decision";
import { EventDetail } from "./_ui/EventDetail";
import { FinancialDetail } from "./_ui/FinancialDetail";
import { CandidacyDetail, SanctionDetail } from "./_ui/GhDetails";
import { avalParam } from "./_ui/kinds";
import {
  type AvalRow,
  candidacyRow,
  contractRow,
  creativeRow,
  eventRow,
  financialRow,
  sanctionRow,
} from "./_ui/rows";

// Los avales de la junta (ADR-195): cada cargo ve lo que le toca decidir y ADMIN ve todo sin
// decidir, porque no decide por la junta.

const [titulo] = tList("T-5083");
export const metadata: Metadata = { title: titulo };

const isPending = (row: { status: string }) => row.status === "PENDING";
const isDecided = (row: { status: string }) => !isPending(row);
const RECENT = 10;

/** Los avales que ve el actor, por tipo; lo de un cargo que no tiene no se consulta. */
async function loadAvales(roles: AdminAreaRoles) {
  const sees = (...seats: BoardSeat[]) => roles.isAdmin || decidesAs(roles, ...seats);
  const [events, sanctions, candidacies, finance, unpaid, contracts, creatives] = await Promise.all(
    [
      sees("PRESIDENT") ? listEventApprovals({}) : [],
      sees("VP_GH") ? listPendingSanctions() : [],
      sees("VP_GH") ? pendingCandidacies() : [],
      sees("VP_FINANCE") ? pendingFinancialApprovals() : [],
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

type Avales = Awaited<ReturnType<typeof loadAvales>>;

/** Lo abierto (los eventos, del riesgo más alto al más bajo) y lo decidido hace poco. */
function splitRows(avales: Avales) {
  const openEvents = avales.events
    .filter((row) => row.status === "PENDING" || row.status === "RETURNED")
    .sort(byRisk);
  const decidedEvents = avales.events.filter(
    (row) => row.status === "APPROVED" || row.status === "REJECTED",
  );
  const financial = avales.financial.map(financialRow);
  const contracts = avales.contracts.map(contractRow);
  const creatives = avales.creatives.map(creativeRow);
  return {
    openEvents: openEvents.length,
    open: [
      ...avales.sanctions.map(sanctionRow),
      ...avales.candidacies.map(candidacyRow),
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

/** El aval que pide la dirección, con lo que su ficha muestra además de la fila. */
async function loadSelection(avales: Avales, query: SearchParams, roles: AdminAreaRoles) {
  const selected = <T extends { id: string }>(rows: T[], param: ReturnType<typeof avalParam>) =>
    rows.find((row) => row.id === single(query[param]));
  const eventId = selected(avales.events, "aval")?.id;
  const [event, protocol] = eventId
    ? await Promise.all([getEventApprovalDetail(eventId), findPublishedCrisisProtocol()])
    : [null, null];
  const sanction = selected(avales.sanctions, "falta");
  const candidacy = selected(avales.candidacies, "postulacion");
  const financial = selected(avales.financial, "finanzas");
  const contract = selected(avales.contracts, "contrato");
  const creative = selected(avales.creatives, "pieza");
  const rubric =
    decidesAs(roles, "VP_GH") && (candidacy || sanction)
      ? await getGhReviewRubric(roles.actor.personId, candidacy ? "CANDIDACY" : "SANCTION")
      : null;
  const names = await personNames([
    financial?.requestedById,
    event?.requestedById,
    ...(event?.entries ?? []).map((entry) => entry.authorId),
  ]);
  return {
    event,
    protocol,
    sanction,
    candidacy,
    financial,
    contract,
    creative,
    rubric,
    names,
  };
}

/** La ficha del aval elegido, si hay; quien no lo decide la ve sin botones. */
function avalDetail(
  selection: Awaited<ReturnType<typeof loadSelection>>,
  roles: AdminAreaRoles,
  notice: ReactNode,
) {
  const { event, protocol, sanction, candidacy, financial, contract, creative, rubric, names } =
    selection;
  if (event) {
    return (
      <EventDetail
        aval={event}
        protocol={protocol}
        names={names}
        canDecide={decidesAs(roles, "PRESIDENT")}
        notice={notice}
      />
    );
  }
  if (creative) {
    return (
      <AvalPanel kind="CREATIVE" title={creative.title} notice={notice}>
        <CreativeDetails piece={creative} />
        {isPending(creative) && (
          <Decision
            kind="CREATIVE"
            id={creative.id}
            canDecide={decidesAs(roles, "VP_COMMUNICATIONS")}
            seat="VP_COMMUNICATIONS"
          />
        )}
      </AvalPanel>
    );
  }
  if (contract) {
    return (
      <AvalPanel kind="CONTRACT" title={contract.title} notice={notice}>
        <ContractDetails row={contract} />
        {isPending(contract) &&
          (decidesAs(roles, "VP_FINANCE", "PRESIDENT") ? (
            <Decision kind="CONTRACT" id={contract.id} canDecide seat="PRESIDENT" />
          ) : (
            <p>{t("T-5176")}</p>
          ))}
      </AvalPanel>
    );
  }
  if (financial) {
    return (
      <FinancialDetail
        aval={financial}
        requestedBy={names.get(financial.requestedById ?? "")}
        canDecide={decidesAs(roles, "VP_FINANCE")}
        notice={notice}
      />
    );
  }
  const gh = { rubric, canDecide: decidesAs(roles, "VP_GH"), notice };
  if (candidacy) return <CandidacyDetail aval={candidacy} {...gh} />;
  if (sanction) return <SanctionDetail aval={sanction} {...gh} />;
  return null;
}

export default async function Page({ searchParams }: PageProps<"/admin/avales">) {
  const roles = await requireAdminAreaRoles("/admin/avales");
  if (!roles.isAdmin && roles.boardSeats.length === 0) redirect("/admin");
  const query = await searchParams;
  const avales = await loadAvales(roles);
  const selection = await loadSelection(avales, query, roles);
  const { open, openEvents, recent } = splitRows(avales);
  const isSelected = (row: AvalRow) => single(query[avalParam(row.kind)]) === row.id;
  const notice = <SavedBanner error={single(query.error)} saved={query.guardado === "1"} />;
  const detail = avalDetail(selection, roles, notice);

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={titulo} description={openEvents > 0 ? t("T-5505") : undefined} />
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
            <AvalList caption={t("T-5500")} rows={open} isSelected={isSelected} />
            {recent.length > 0 ? (
              <AvalList caption={tList("T-5086")[6]} rows={recent} isSelected={isSelected} />
            ) : null}
          </div>
        }
        detail={detail}
      />
    </div>
  );
}
