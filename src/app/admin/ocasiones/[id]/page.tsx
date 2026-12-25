import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOperator } from "@/app/_authz/occasion";
import { requireStepUp } from "@/app/_lib/actor";
import { single } from "@/app/_lib/search";
import { loadOccasionConsole } from "@/app/_reads/occasion-console";
import { getEnv } from "@/env";
import {
  buildLiveSnapshot,
  CHECK_IN_STATUSES,
  getOccasion,
  type OccasionListRow,
  surveySummary,
} from "@/modules/participation";
import {
  liveConsoleLabels,
  occasionKindLabel,
  occasionStatusCell,
} from "@/modules/participation/admin";
import { ConsolaEnVivo } from "@/modules/participation/components/ConsolaEnVivo";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { AssemblyPolls } from "./_ui/AssemblyPolls";
import { CancelCheckInPanel, CancelOccasionPanel } from "./_ui/CancelPanels";
import { CheckInsTable } from "./_ui/CheckInsTable";
import { ManualCheckIn } from "./_ui/ManualCheckIn";
import { OccasionActions } from "./_ui/OccasionActions";
import { OccasionScores } from "./_ui/OccasionScores";
import { PendingCheckIns } from "./_ui/PendingCheckIns";
import { SurveyResults } from "./_ui/SurveyResults";
import { canRegisterByHand } from "./manual-check-in";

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

function consoleLabels() {
  return {
    qrTitle: t("T-586"),
    qrAlt: t("T-586"),
    link: t("T-611", { url: "{url}" }),
    code: t("T-587", { codigo: "{codigo}", s: "{s}" }),
    stale: t("T-3260"),
    recentTitle: t("T-603"),
    recentEmpty: t("T-671"),
    ...liveConsoleLabels(),
  };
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
  if (accion === "cancelar" && liveCredits) requireStepUp(actor, `${base}?accion=cancelar`);

  const status = CHECK_IN_STATUSES.find((item) => item === single(search.estado));
  const [snapshot, { people, committeeNames, scores, results, entries, pending }] =
    await Promise.all([buildLiveSnapshot(occasion), loadOccasionConsole(occasion, { q, status })]);
  const toCancel = checkInParam
    ? entries.find(({ checkIn }) => checkIn.id === checkInParam)
    : undefined;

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
        labels={consoleLabels()}
      />
      {canRegisterByHand(actor, occasion) ? (
        <ManualCheckIn occasion={occasion} q={q} results={results} />
      ) : null}
      {occasion.points > 0 ? (
        <OccasionScores scores={scores} committeeName={committeeNames} />
      ) : null}
      <CheckInsTable occasionId={id} entries={entries} status={status} canDecide={actor.isAdmin} />
      {occasion.kind === "ASSEMBLY" ? <AssemblyPolls occasionId={id} /> : null}
      {accion === "cancelar" && actor.isAdmin ? <CancelOccasionPanel occasion={occasion} /> : null}
      {accion === "anular" && actor.isAdmin && toCancel ? (
        <CancelCheckInPanel checkIn={toCancel.checkIn} name={toCancel.name} />
      ) : null}
      {occasion.status === "CLOSED" ? <SurveyResults survey={survey} /> : null}
    </div>
  );
}
