import type { ComponentProps } from "react";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { PlainTableHead } from "@/app/admin/_kit/table";
import type { getChallengeAdmin, listOccasionsForTerm } from "@/modules/participation";
import { ChallengeCard } from "@/modules/participation/components/ChallengeCard";
import { ChallengeEditor } from "@/modules/participation/components/ChallengeEditor";
import type { getPeopleByIds } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { t, tList } from "@/shared/copy";
import { formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { deliveryStatusLabel } from "../../../_ui/delivery-labels";
import { evidenceFiles } from "../../../_ui/evidence-files";
import { AnnulPanel, ReasonPanel } from "../../../_ui/ReasonPanel";
import { reviewAction } from "../../../revision/actions";
import {
  cancelChallengeAction,
  duplicateChallengeAction,
  publishChallengeAction,
  saveChallengeAction,
} from "../../actions";

type ChallengeDetail = NonNullable<Awaited<ReturnType<typeof getChallengeAdmin>>>;
type Challenge = ChallengeDetail["challenge"];

/** El editor del reto; al publicarlo quedan congelados los campos que ya vio el miembro. */
export function ChallengeForm({
  detail: { challenge, questions },
  occasions,
  committees,
  defaults,
  back,
}: {
  detail: ChallengeDetail;
  occasions: Awaited<ReturnType<typeof listOccasionsForTerm>>;
  committees: ComponentProps<typeof ChallengeEditor>["committees"];
  defaults: ComponentProps<typeof ChallengeEditor>["defaults"];
  back: string;
}) {
  const locked = challenge.status !== "DRAFT";
  return (
    <RecordForm
      action={saveChallengeAction}
      className="flex flex-col gap-6"
      hidden={{ id: challenge.id, back }}
    >
      {locked ? <p className="text-sm text-tinta-suave">{t("T-2512")}</p> : null}
      <ChallengeEditor
        initial={{
          kind: challenge.kind,
          title: challenge.title,
          description: challenge.description,
          audience: challenge.audience,
          audienceCommitteeIds: challenge.audienceCommitteeIds,
          opensAt: utcToBogotaInput(challenge.opensAt),
          closesAt: utcToBogotaInput(challenge.closesAt),
          basePoints: challenge.basePoints,
          passPercent: challenge.passPercent,
          occasionId: challenge.occasionId,
          questions: questions.map((question) => ({
            prompt: question.prompt,
            options: question.options,
            correctIndex: question.correctIndex,
          })),
        }}
        occasions={occasions
          .filter((item) => item.points > 0)
          .map((item) => ({ id: item.id, label: item.title }))}
        committees={committees.map((item) => ({ id: item.id, name: item.name }))}
        locked={locked}
        defaults={defaults}
      />
      <div className="flex flex-wrap items-center gap-3">
        <AdminSubmitButton type="submit" className="boton-primario">
          {tList("T-2510")[0]}
        </AdminSubmitButton>
        <Link href="/admin/gamificacion/retos" className="boton-secundario">
          {t("T-254")}
        </Link>
      </div>
    </RecordForm>
  );
}

export function ChallengeActions({ challenge, back }: { challenge: Challenge; back: string }) {
  const [, publish, cancel, duplicate] = tList("T-2510");
  return (
    <div className="flex flex-wrap gap-3">
      {challenge.status === "DRAFT" ? (
        <ActionForm action={publishChallengeAction}>
          <HiddenFields values={{ id: challenge.id, back }} />
          <AdminSubmitButton type="submit" className="boton-calido">
            {publish}
          </AdminSubmitButton>
          <p className="mt-1 max-w-md text-xs text-tinta-suave">{t("T-2512")}</p>
        </ActionForm>
      ) : null}
      {challenge.status !== "CANCELLED" ? (
        <Link href={`${back}?accion=cancelar`} className="boton-secundario">
          {cancel}
        </Link>
      ) : null}
      <ActionForm action={duplicateChallengeAction}>
        <HiddenFields values={{ id: challenge.id, back }} />
        <AdminSubmitButton type="submit" className="boton-secundario">
          {duplicate}
        </AdminSubmitButton>
      </ActionForm>
    </div>
  );
}

/** Cómo ve el reto un miembro, y la ocasión que lo cumple. */
export function ChallengePreview({
  challenge,
  occasion,
}: Pick<ChallengeDetail, "challenge" | "occasion">) {
  return (
    <section aria-label={t("T-2516")} className="flex flex-col gap-3">
      <h2 className="text-display-md">{t("T-2516")}</h2>
      <ChallengeCard
        card={{
          title: challenge.title,
          kind: challenge.kind,
          audience: challenge.audience,
          closesAt: challenge.closesAt,
          basePoints: challenge.basePoints,
          state: challenge.state,
        }}
      />
      {occasion ? (
        <p className="text-sm text-tinta-suave">
          {occasion.title} · {formatDateTime(occasion.startsAt)} · {occasion.points} pts ·{" "}
          <Link href={`/a/${occasion.publicId}`} className="underline">
            /a/{occasion.publicId}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function TriviaQuestions({ questions }: Pick<ChallengeDetail, "questions">) {
  return (
    <section aria-label={t("T-2509")} className="flex flex-col gap-3">
      <h2 className="text-display-md">{t("T-2509")}</h2>
      <ol className="flex list-decimal flex-col gap-4 pl-6">
        {questions.map((question) => (
          <li key={question.id}>
            <p className="font-semibold">{question.prompt}</p>
            <ul className="mt-1 flex list-none flex-col gap-1 p-0 text-sm">
              {question.options.map((option, index) => (
                <li
                  key={`${question.id}-${index + 1}`}
                  className={index === question.correctIndex ? "font-semibold text-oe-blue" : ""}
                >
                  {option}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ParticipantActions({
  participation,
  kind,
  back,
}: {
  participation: ChallengeDetail["participants"][number]["participation"];
  kind: Challenge["kind"];
  back: string;
}) {
  const [approve, reject, annul] = tList("T-2525");
  return (
    <div className="flex flex-wrap gap-2">
      {participation.status === "PENDING" && kind === "EVIDENCE" ? (
        <>
          <ActionForm action={reviewAction}>
            <HiddenFields
              values={{ participationId: participation.id, decision: "APPROVE", back }}
            />
            <AdminSubmitButton className="boton-primario min-h-8 px-3 py-1 text-xs">
              {approve}
            </AdminSubmitButton>
          </ActionForm>
          <Link
            href={`${back}?accion=rechazar&participationId=${participation.id}`}
            className="boton-secundario min-h-8 px-3 py-1 text-xs"
          >
            {reject}
          </Link>
        </>
      ) : null}
      {participation.status === "COMPLETED" ? (
        <Link
          href={`${back}?accion=anular&participationId=${participation.id}`}
          className="boton-secundario min-h-8 px-3 py-1 text-xs"
        >
          {annul}
        </Link>
      ) : null}
    </div>
  );
}

/** El panel que la dirección pide con `?accion=`: cancelar el reto, o rechazar o anular una entrega. */
export function ActionPanel({
  action,
  challenge,
  participationId,
  granted,
  back,
}: {
  action: string;
  challenge: Challenge;
  participationId: string;
  granted: boolean;
  back: string;
}) {
  if (action === "cancelar" && challenge.status !== "CANCELLED") {
    return (
      <ReasonPanel
        title={tList("T-2510")[2]}
        label={t("T-2514")}
        action={cancelChallengeAction}
        hidden={{ id: challenge.id }}
        back={back}
      >
        {granted ? (
          <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 text-oe-navy">{t("T-2515")}</p>
        ) : null}
      </ReasonPanel>
    );
  }
  if (action === "rechazar" && participationId) {
    return (
      <ReasonPanel
        title={t("T-2526")}
        submit={t("T-253")}
        action={reviewAction}
        hidden={{ participationId, decision: "REJECT" }}
        back={back}
      />
    );
  }
  if (action === "anular" && participationId) {
    return <AnnulPanel participationId={participationId} back={back} />;
  }
  return null;
}

/** Quiénes participaron, con su entrega y su premio. Va como función, no como componente: así sus
 *  enlaces de descarga siguen en el árbol de la página. */
export function participantsSection({
  kind,
  participants,
  deciders,
  back,
}: {
  kind: Challenge["kind"];
  participants: ChallengeDetail["participants"];
  deciders: Awaited<ReturnType<typeof getPeopleByIds>>;
  back: string;
}) {
  const columns = tList("T-2518");
  return (
    <section aria-label={t("T-2517")} className="flex flex-col gap-3">
      <h2 className="text-display-md">{t("T-2517")}</h2>
      {participants.length === 0 ? (
        <p className="text-tinta-suave">{t("T-256")}</p>
      ) : (
        <AdminTableRegion label={t("T-2517")}>
          <table className="admin-data-table w-full text-sm">
            <PlainTableHead columns={columns} withActions />
            <tbody>
              {participants.map((row) => (
                <tr key={row.participation.id} className="border-borde border-t align-top">
                  <td data-label={columns[0]} className="py-2 pr-4 font-semibold">
                    {row.personName}
                  </td>
                  <td data-label={columns[1]} className="py-2 pr-4">
                    {deliveryStatusLabel(row.participation.status)}
                  </td>
                  <td data-label={columns[2]} className="py-2 pr-4 whitespace-nowrap">
                    {formatDateTime(row.participation.submittedAt)}
                  </td>
                  <td data-label={columns[3]} className="py-2 pr-4 tabular-nums">
                    {row.reward ? `${row.reward.baseGranted} + ${row.reward.extraPoints}` : "—"}
                  </td>
                  <td data-label={columns[4]} className="py-2 pr-4">
                    {row.boosterKind ?? "—"}
                  </td>
                  <td data-label={columns[5]} className="py-2 pr-4">
                    {deciders.get(row.participation.decidedById ?? "")?.fullName?.trim() ?? "—"}
                  </td>
                  <td className="py-2">
                    <ParticipantActions participation={row.participation} kind={kind} back={back} />
                    {evidenceFiles(row.files, back, {
                      className: "mt-2 flex list-none flex-col gap-1 p-0 text-xs",
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableRegion>
      )}
    </section>
  );
}
