import type { ReactNode } from "react";
import {
  type ChallengeState,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_FILES,
  EVIDENCE_MIN_BYTES,
  EVIDENCE_TEXT_MAX,
  EVIDENCE_TEXT_MIN,
  EVIDENCE_TYPES,
  type MemberChallengeDetail,
} from "@/modules/participation";
import { EvidenceUploader } from "@/modules/participation/components/EvidenceUploader";
import { RewardBreakdown } from "@/modules/participation/components/RewardBreakdown";
import { Trivia } from "@/modules/participation/components/Trivia";
import { MomentoExito } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { discardEvidenceUploadAction, submitEvidenceAction, submitTriviaAction } from "../actions";
import { TriviaResult } from "./TriviaResult";

/** Un reto programado todavía no abre: sin aviso, la ficha ya muestra la fecha límite. */
function ClosedNotice({ state }: { state: ChallengeState }) {
  return state === "SCHEDULED" ? null : <p className="text-sm text-tinta-suave">{t("T-2438")}</p>;
}

/** En qué va la entrega de un presencial o de una evidencia; sin entrega, lo que hay para hacer. */
function Delivery({
  challenge,
  pending,
  children,
}: {
  challenge: MemberChallengeDetail;
  pending: string;
  children: ReactNode;
}) {
  const participation = challenge.participation;
  if (participation?.status === "COMPLETED") {
    return (
      <section className="flex flex-col gap-2">
        <MomentoExito clave={`reto:${challenge.id}`} />
        <p className="font-semibold">
          {t("T-2434", { n: challenge.rewardPoints ?? challenge.basePoints })}
        </p>
        {participation.reward ? (
          <RewardBreakdown reward={participation.reward} boosterKind={challenge.boosterKind} />
        ) : null}
      </section>
    );
  }
  if (participation?.status === "PENDING") {
    return (
      <section className="flex flex-col gap-1">
        <p className="font-semibold">{pending}</p>
        {challenge.pendingPoints != null ? (
          <p className="text-sm text-tinta-suave">{t("T-2572", { n: challenge.pendingPoints })}</p>
        ) : null}
      </section>
    );
  }
  if (participation?.status === "REJECTED" || participation?.status === "ANNULLED") {
    return <p className="font-semibold">{t("T-2432", { motivo: participation.reason ?? "—" })}</p>;
  }
  return challenge.state === "OPEN" ? children : <ClosedNotice state={challenge.state} />;
}

function CheckInPrompt({ challenge }: { challenge: MemberChallengeDetail }) {
  return (
    <section className="flex flex-col items-start gap-3">
      <p>
        {t("T-2417", {
          actividad: challenge.occasion?.title ?? "",
          fecha: formatDateTime(challenge.closesAt),
        })}
      </p>
      {challenge.occasion ? (
        <Link href={`/a/${challenge.occasion.publicId}`} className="boton-primario">
          {tList("T-2420")[3]}
        </Link>
      ) : null}
    </section>
  );
}

export function ChallengeAction({ challenge }: { challenge: MemberChallengeDetail }) {
  switch (challenge.kind) {
    case "PRESENTIAL":
      return (
        <Delivery challenge={challenge} pending={t("T-2449")}>
          <CheckInPrompt challenge={challenge} />
        </Delivery>
      );
    case "EVIDENCE":
      return (
        <Delivery challenge={challenge} pending={t("T-2433")}>
          <EvidenceUploader
            challengeId={challenge.id}
            textMin={EVIDENCE_TEXT_MIN}
            textMax={EVIDENCE_TEXT_MAX}
            maxFiles={EVIDENCE_MAX_FILES}
            minBytes={EVIDENCE_MIN_BYTES}
            maxBytes={EVIDENCE_MAX_BYTES}
            allowedTypes={Object.keys(EVIDENCE_TYPES)}
            onSubmit={submitEvidenceAction}
            onDiscard={discardEvidenceUploadAction}
          />
        </Delivery>
      );
    case "TRIVIA":
      if (challenge.participation) {
        return <TriviaResult challenge={challenge} participation={challenge.participation} />;
      }
      return challenge.state === "OPEN" ? (
        <Trivia
          challengeId={challenge.id}
          questions={challenge.questions}
          passPercent={challenge.passPercent ?? 100}
          onSubmit={submitTriviaAction}
        />
      ) : (
        <ClosedNotice state={challenge.state} />
      );
  }
}
