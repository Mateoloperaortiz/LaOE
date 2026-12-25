import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireOperator } from "@/app/_authz/occasion";
import { single } from "@/app/_lib/search";
import { getEnv } from "@/env";
import { listExcuseStates } from "@/modules/crm";
import { hasRecentStepUp } from "@/modules/identity";
import {
  buildLiveSnapshot,
  CHECK_IN_STATUSES,
  getOccasion,
  listCheckIns,
  listOccasionScores,
  type OccasionListRow,
  surveySummary,
} from "@/modules/participation";
import {
  liveConsoleLabels,
  occasionKindLabel,
  occasionStatusCell,
} from "@/modules/participation/admin";
import { ConsolaEnVivo } from "@/modules/participation/components/ConsolaEnVivo";
import {
  getPeopleByIds,
  listAllCommittees,
  listTermCommitteeMembers,
  searchMembersByName,
} from "@/modules/people";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { AssemblyPolls } from "./_ui/AssemblyPolls";
import { CancelCheckInPanel, CancelOccasionPanel } from "./_ui/CancelPanels";
import { CheckInsTable } from "./_ui/CheckInsTable";
import { canRegisterByHand, ManualCheckIn } from "./_ui/ManualCheckIn";
import { OccasionActions } from "./_ui/OccasionActions";
import { OccasionScores } from "./_ui/OccasionScores";
import { PendingCheckIns } from "./_ui/PendingCheckIns";
import { SurveyResults } from "./_ui/SurveyResults";

// Consola de la ocasión (ADR-035): QR con el código rotativo, contador en vivo, pendientes, alta
// manual, ciclo de vida y score por comité.

export async function generateMetadata({
  params,
}: PageProps<"/admin/ocasiones/[id]">): Promise<Metadata> {
  const { id } = await params;
  const occasion = await getOccasion(id);
  return { title: occasion ? t("T-584", { título: occasion.title }) : "" };
}

function OccasionHeader({
  occasion,
  saved,
  error,
}: {
  occasion: OccasionListRow;
  saved: boolean;
  error: string;
}) {
  const cell = occasionStatusCell(occasion.status);
  return (
    <header className="flex flex-col gap-3" data-imprimir>
      <div className="flex flex-wrap items-center gap-2">
        <Insignia fondo={cell.badge}>{cell.text}</Insignia>
        <span className="eyebrow">{occasionKindLabel(occasion)}</span>
      </div>
      <h1 className="text-display-lg">{t("T-584", { título: occasion.title })}</h1>
      <p className="text-tinta-suave">
        {formatDateRange(occasion.startsAt, occasion.endsAt)}
        {occasion.location ? ` · ${occasion.location}` : ""}
        {" · "}
        {occasion.points > 0 ? t("T-529", { n: occasion.points }) : t("T-530")}
      </p>
      {occasion.status === "CLOSED" && occasion.closedAt ? (
        <p className="text-sm">{t("T-612", { fecha: formatDateTime(occasion.closedAt) })}</p>
      ) : null}
      {occasion.status === "CANCELLED" ? (
        <p className="text-sm text-oe-orange">
          {t("T-613", {
            fecha: formatDateTime(occasion.updatedAt),
            motivo: occasion.cancelReason ?? "—",
          })}
        </p>
      ) : null}
      <DoneNotice look="blue">{saved ? t("T-259") : null}</DoneNotice>
      <ErrorNotice>{error}</ErrorNotice>
    </header>
  );
}

/** Los comités de cada persona en el término, sin aquellos de los que salió. */
function committeesByPerson(
  roster: Awaited<ReturnType<typeof listTermCommitteeMembers>>,
  committeeName: ReadonlyMap<string, string>,
): Map<string, string[]> {
  const committeesOf = new Map<string, string[]>();
  for (const member of roster) {
    if (member.leftAt) continue;
    const names = committeesOf.get(member.personId) ?? [];
    names.push(committeeName.get(member.committeeId) ?? "");
    committeesOf.set(member.personId, names);
  }
  return committeesOf;
}

export default async function ConsolaPage({
  params,
  searchParams,
}: PageProps<"/admin/ocasiones/[id]">) {
  const { id } = await params;
  const search = await searchParams;
  const accion = single(search.accion);
  const q = single(search.q).trim();
  const checkInParam = single(search.checkIn);
  const base = `/admin/ocasiones/${id}`;

  const found = await requireOperator(id, base);
  if (!found) {
    notFound();
  }
  const { actor, occasion } = found;
  const survey = occasion.status === "CLOSED" ? await surveySummary(id) : null;
  const liveCredits = occasion.points > 0 && occasion.approvedCount > 0;
  if (accion === "cancelar" && liveCredits && !hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(`${base}?accion=cancelar`)}`);
  }

  const status = CHECK_IN_STATUSES.find((item) => item === single(search.estado));
  const [snapshot, checkIns, roster, committees, scores, results, excuses] = await Promise.all([
    buildLiveSnapshot(occasion),
    listCheckIns(id, status && [status]),
    listTermCommitteeMembers(occasion.termId),
    listAllCommittees(),
    listOccasionScores(id),
    q ? searchMembersByName(q) : [],
    listExcuseStates({ occasionId: id }),
  ]);
  const excuseStates = new Map(excuses.map((item) => [item.personId, item.status]));
  const people = await getPeopleByIds(checkIns.map((item) => item.personId));
  const committeeName = new Map(committees.map((item) => [item.id, item.name]));
  const committeesOf = committeesByPerson(roster, committeeName);
  const nameOf = (personId: string) => people.get(personId)?.fullName.trim();
  const pending = checkIns.filter((item) => item.status === "PENDING");
  const toCancel = checkInParam ? checkIns.find((item) => item.id === checkInParam) : undefined;

  return (
    <div className="flex flex-col gap-8" data-imprime-solo>
      <OccasionHeader
        occasion={occasion}
        saved={single(search.guardado) === "1"}
        error={single(search.error)}
      />
      <OccasionActions occasion={occasion} actor={actor} />
      {actor.isAdmin && pending.length > 0 ? (
        <PendingCheckIns occasionId={id} pending={pending} people={people} />
      ) : null}
      <ConsolaEnVivo
        occasionId={id}
        initial={snapshot}
        locale="es-CO"
        timeZone={getEnv().APP_TIMEZONE}
        labels={{
          qrTitle: t("T-586"),
          qrAlt: t("T-586"),
          link: t("T-611", { url: "{url}" }),
          code: t("T-587", { codigo: "{codigo}", s: "{s}" }),
          stale: t("T-3260"),
          recentTitle: t("T-603"),
          recentEmpty: t("T-671"),
          ...liveConsoleLabels(),
        }}
      />
      {canRegisterByHand(actor, occasion) ? (
        <ManualCheckIn occasion={occasion} q={q} results={results} />
      ) : null}
      {occasion.points > 0 ? (
        <OccasionScores scores={scores} committeeName={committeeName} />
      ) : null}
      <CheckInsTable
        occasionId={id}
        entries={checkIns.map((item) => ({
          checkIn: item,
          name: nameOf(item.personId),
          committees: committeesOf.get(item.personId) ?? [],
          excuse: excuseStates.get(item.personId),
        }))}
        status={status}
        canDecide={actor.isAdmin}
      />
      {occasion.kind === "ASSEMBLY" ? <AssemblyPolls occasionId={id} /> : null}
      {accion === "cancelar" && actor.isAdmin ? <CancelOccasionPanel occasion={occasion} /> : null}
      {accion === "anular" && actor.isAdmin && toCancel ? (
        <CancelCheckInPanel checkIn={toCancel} name={nameOf(toCancel.personId)} />
      ) : null}
      {occasion.status === "CLOSED" ? <SurveyResults survey={survey} /> : null}
    </div>
  );
}
