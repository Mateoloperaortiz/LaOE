import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStepUp } from "@/app/_lib/actor";
import { single } from "@/app/_lib/search";
import { DownloadNotice } from "@/app/admin/_kit/DownloadNotice";
import { requireAdminActor } from "@/modules/identity";
import {
  getChallengeAdmin,
  hasGrantedRewards,
  listOccasionsForTerm,
  loadGamificationSettings,
} from "@/modules/participation";
import { getPeopleByIds, listCommitteesForSelection } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import {
  ActionPanel,
  ChallengeActions,
  ChallengeForm,
  ChallengePreview,
  participantsSection,
  TriviaQuestions,
} from "./_ui/ChallengeSections";

// Detalle de un reto (ADR-067): editor con campos congelados tras publicar, vista previa de
// miembro, acciones de ciclo de vida y la tabla de participantes con revisión.

export const metadata: Metadata = { title: tList("T-2405")[1] };

export default async function RetoPage({
  params,
  searchParams,
}: PageProps<"/admin/gamificacion/retos/[id]">) {
  const { id } = await params;
  const actor = await requireAdminActor(`/admin/gamificacion/retos/${id}`);
  const search = await searchParams;
  const accion = single(search.accion);
  const participationId = single(search.participationId);
  const back = `/admin/gamificacion/retos/${id}`;

  const [detail, settings] = await Promise.all([getChallengeAdmin(id), loadGamificationSettings()]);
  if (!detail) {
    notFound();
  }
  // Un comité desactivado después de publicar el reto sigue visible en su audiencia.
  const committees = await listCommitteesForSelection(detail.challenge.audienceCommitteeIds);
  const { challenge, participants } = detail;
  const granted = challenge.status !== "CANCELLED" ? await hasGrantedRewards(id) : false;
  if (accion === "cancelar" && granted) {
    requireStepUp(actor, `${back}?accion=cancelar`);
  }
  // Anular un premio entregado también exige step-up: se reautentica antes de abrir el panel.
  if (accion === "anular" && participationId) {
    requireStepUp(actor, `${back}?accion=anular&participationId=${participationId}`);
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
          <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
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
      <ChallengePreview challenge={challenge} occasion={detail.occasion} />
      {challenge.kind === "TRIVIA" ? <TriviaQuestions questions={detail.questions} /> : null}

      {participantsSection({ kind: challenge.kind, participants, deciders, back })}

      {/* La `key` cierra un panel y abre otro al cambiar de acción: el motivo escrito no se hereda. */}
      <ActionPanel
        key={accion}
        action={accion}
        challenge={challenge}
        participationId={participationId}
        granted={granted}
        back={back}
      />
    </div>
  );
}
