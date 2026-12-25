import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { downloadHref } from "@/app/_lib/download";
import { single } from "@/app/_lib/search";
import { DownloadNotice } from "@/app/admin/_kit/DownloadNotice";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
import {
  getChallengeAdmin,
  hasGrantedRewards,
  listOccasionsForTerm,
  loadGamificationSettings,
} from "@/modules/participation";
import { getPeopleByIds, listCommitteesForSelection } from "@/modules/people";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { evidenceState } from "../../_ui/evidence-state";
import { AnnulPanel, ReasonPanel } from "../../_ui/ReasonPanel";
import { reviewAction } from "../../revision/actions";
import { cancelChallengeAction } from "../actions";
import {
  ChallengeActions,
  ChallengeForm,
  ChallengePreview,
  ParticipantActions,
  TriviaQuestions,
} from "./_ui/ChallengeSections";

// Detalle de un reto (ADR-067): editor con campos congelados tras publicar, vista previa de
// miembro, acciones de ciclo de vida y la tabla de participantes con revisión.

export const metadata: Metadata = { title: tList("T-2405")[1] };

// Los estados que T-2410 nombra, en su orden. Uno que no está entre ellos (una entrega anulada)
// muestra su código: es el respaldo de siempre.
const MEMBER_STATES = ["AVAILABLE", "SENT", "PENDING", "COMPLETED", "REJECTED", "EXPIRED"] as const;

export default async function RetoPage({
  params,
  searchParams,
}: PageProps<"/admin/gamificacion/retos/[id]">) {
  const { id } = await params;
  const actor = await requireAdminActor(`/admin/gamificacion/retos/${id}`);
  const search = await searchParams;
  const accion = single(search.accion);
  const participationId = single(search.participationId);
  const error = single(search.error);
  const guardado = single(search.guardado) === "1";
  const back = `/admin/gamificacion/retos/${id}`;

  const [detail, settings] = await Promise.all([getChallengeAdmin(id), loadGamificationSettings()]);
  if (!detail) {
    notFound();
  }
  // Un comité desactivado después de publicar el reto sigue visible en su audiencia.
  const committees = await listCommitteesForSelection(detail.challenge.audienceCommitteeIds);
  const { challenge, questions, occasion, participants } = detail;
  const participantColumns = tList("T-2518");
  const participationStates: Readonly<Record<string, string>> = tLabels("T-2410", MEMBER_STATES);
  const granted = challenge.status !== "CANCELLED" ? await hasGrantedRewards(id) : false;
  const needsStepUp = accion === "cancelar" && granted && !hasRecentStepUp(actor);
  if (needsStepUp) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(`${back}?accion=cancelar`)}`);
  }
  // Anular un premio entregado también exige step-up: se reautentica antes de abrir el panel.
  if (accion === "anular" && participationId && !hasRecentStepUp(actor)) {
    redirect(
      `/ingresar/paso?next=${encodeURIComponent(`${back}?accion=anular&participationId=${participationId}`)}`,
    );
  }
  const occasions = await listOccasionsForTerm(challenge.termId, ["DRAFT", "OPEN"]);
  const deciders = await getPeopleByIds(
    participants
      .map((row) => row.participation.decidedById)
      .filter((id): id is string => id !== null),
  );

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="eyebrow text-xs">
            <Link href="/admin/gamificacion/retos" className="underline">
              {tList("T-2404")[1]}
            </Link>
          </p>
          <h1 className="text-display-lg">{challenge.title}</h1>
          <DoneNotice look="blue">{guardado ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{error}</ErrorNotice>
        </div>
      </header>

      <DownloadNotice searchParams={search} />
      <ChallengeForm
        detail={detail}
        occasions={occasions}
        committees={committees}
        defaults={settings.defaults}
        back={back}
      />
      <ChallengeActions challenge={challenge} back={back} />
      <ChallengePreview challenge={challenge} occasion={occasion} />
      {challenge.kind === "TRIVIA" ? <TriviaQuestions questions={questions} /> : null}

      <section aria-label={t("T-2517")} className="flex flex-col gap-3">
        <h2 className="text-display-md">{t("T-2517")}</h2>
        {participants.length === 0 ? (
          <p className="text-tinta-suave">{t("T-256")}</p>
        ) : (
          <AdminTableRegion label={t("T-2517")}>
            <table className="admin-data-table w-full text-sm">
              <thead>
                <tr className="text-left">
                  {participantColumns.map((label) => (
                    <th scope="col" key={label} className="eyebrow py-2 pr-4 text-xs">
                      {label}
                    </th>
                  ))}
                  <th scope="col" className="py-2" />
                </tr>
              </thead>
              <tbody>
                {participants.map((row) => (
                  <tr key={row.participation.id} className="border-borde border-t align-top">
                    <td data-label={participantColumns[0]} className="py-2 pr-4 font-semibold">
                      {row.personName}
                    </td>
                    <td data-label={participantColumns[1]} className="py-2 pr-4">
                      {participationStates[row.participation.status] ?? row.participation.status}
                    </td>
                    <td data-label={participantColumns[2]} className="py-2 pr-4 whitespace-nowrap">
                      {formatDateTime(row.participation.submittedAt)}
                    </td>
                    <td data-label={participantColumns[3]} className="py-2 pr-4 tabular-nums">
                      {row.reward ? `${row.reward.baseGranted} + ${row.reward.extraPoints}` : "—"}
                    </td>
                    <td data-label={participantColumns[4]} className="py-2 pr-4">
                      {row.boosterKind ?? "—"}
                    </td>
                    <td data-label={participantColumns[5]} className="py-2 pr-4">
                      {row.participation.decidedById
                        ? (deciders.get(row.participation.decidedById)?.fullName?.trim() ?? "—")
                        : "—"}
                    </td>
                    <td className="py-2">
                      <ParticipantActions
                        participation={row.participation}
                        kind={challenge.kind}
                        back={back}
                      />
                      {row.files.length > 0 ? (
                        <ul className="mt-2 flex list-none flex-col gap-1 p-0 text-xs">
                          {row.files.map((file) => (
                            <li key={file.id}>
                              {evidenceState(file) ? (
                                <span className="text-tinta-suave">{evidenceState(file)}</span>
                              ) : (
                                <Link
                                  href={downloadHref(`/api/retos/evidencia/${file.id}`, back)}
                                  className="underline"
                                >
                                  {file.objectKey}
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTableRegion>
        )}
      </section>

      {accion === "cancelar" && challenge.status !== "CANCELLED" ? (
        <ReasonPanel
          title={tList("T-2510")[2]}
          label={t("T-2514")}
          action={cancelChallengeAction}
          back={back}
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="back" value={back} />
          {granted ? (
            <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 text-oe-navy">{t("T-2515")}</p>
          ) : null}
        </ReasonPanel>
      ) : null}

      {accion === "rechazar" && participationId ? (
        <ReasonPanel title={t("T-2526")} submit={t("T-253")} action={reviewAction} back={back}>
          <input type="hidden" name="participationId" value={participationId} />
          <input type="hidden" name="decision" value="REJECT" />
          <input type="hidden" name="back" value={back} />
        </ReasonPanel>
      ) : null}

      {accion === "anular" && participationId ? (
        <AnnulPanel participationId={participationId} back={back} />
      ) : null}
    </div>
  );
}
