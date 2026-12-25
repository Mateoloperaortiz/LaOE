import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { decidesAs } from "@/app/_authz/seats";
import { personNames } from "@/app/_lib/person-names";
import { EventApprovalHistory, RedRiskNotice } from "@/app/_ui/event-approval";
import { findPublishedCrisisProtocol } from "@/modules/content";
import { eventApprovalStatusLabel, getEventApprovalDetail } from "@/modules/finance";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { isRecordId } from "@/shared/lib/record-id";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PrintButton } from "@/shared/ui/PrintButton";
import { approvalHref } from "../../../_kit/approval-kinds";
import { Fact } from "../../../_kit/facts";
import { DecisionFacts } from "../../_ui/DecisionFacts";

// El aval de evento en una hoja para imprimir o guardar en PDF (ADR-197), con la versión vigente,
// el semáforo y la historia. Lo ven la Presidencia, ADMIN y quien maneja las finanzas del comité
// que lo pidió.

const [, title] = tList("T-5114");
export const metadata: Metadata = { title };

export default async function Page({ params }: PageProps<"/admin/avales/[id]/imprimir">) {
  const { id } = await params;
  if (!isRecordId(id)) notFound();
  const roles = await requireAdminAreaRoles(`/admin/avales/${id}/imprimir`);
  const approval = await getEventApprovalDetail(id);
  if (!approval) notFound();
  const isPresidency = decidesAs(roles, "PRESIDENT");
  const managesFinance = roles.committees.some(
    (item) => item.committee.id === approval.committeeId && item.capabilities.includes("FINANCE"),
  );
  if (!roles.isAdmin && !isPresidency && !managesFinance) redirect("/admin");

  const [protocol, names] = await Promise.all([
    approval.riskLevel === "RED" ? findPublishedCrisisProtocol() : null,
    personNames([
      approval.requestedById,
      approval.decidedById,
      ...approval.entries.map((entry) => entry.authorId),
    ]),
  ]);
  const name = (personId: string | null) => names.get(personId ?? "") ?? "—";
  const [committee, event, eventOn, requestedBy, status, requestedAt] = tList("T-5085");
  const [, , version, decidedBy, decidedAt] = tList("T-5114");
  const backLabel = tList("T-5086")[7];
  const back =
    roles.isAdmin || isPresidency
      ? approvalHref("EVENT", approval.id)
      : `/admin/comites/${approval.committeeSlug}?area=finanzas`;

  return (
    <div data-imprime-solo className="flex flex-col gap-6">
      <div data-no-imprimir className="flex flex-wrap items-center gap-3">
        <Link href={back}>{backLabel}</Link>
        <PrintButton />
      </div>
      <article data-imprimir className="flex max-w-3xl flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="eyebrow text-xs">
            {title} · {version.replace("{versión}", String(approval.version))}
          </p>
          <h1 className="text-display-md">{approval.title}</h1>
        </header>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <Fact label={committee}>{approval.committeeName}</Fact>
          <Fact label={event}>{approval.title}</Fact>
          <Fact label={eventOn}>{formatDay(approval.eventOn)}</Fact>
          <Fact label={requestedBy}>{name(approval.requestedById)}</Fact>
          <Fact label={requestedAt}>{formatDateTime(approval.requestedAt)}</Fact>
          <Fact label={status}>{eventApprovalStatusLabel(approval.status)}</Fact>
          {approval.decidedAt ? (
            <>
              <Fact label={decidedBy}>{name(approval.decidedById)}</Fact>
              <Fact label={decidedAt}>{formatDateTime(approval.decidedAt)}</Fact>
            </>
          ) : null}
          <DecisionFacts approval={approval} />
        </dl>
        {approval.riskLevel === "RED" ? <RedRiskNotice protocol={protocol} /> : null}
        {approval.description ? (
          <p className="text-sm whitespace-pre-line">{approval.description}</p>
        ) : null}
        <EventApprovalHistory
          entries={approval.entries}
          names={names}
          headingId="aval-historia-hoja"
        />
      </article>
    </div>
  );
}
