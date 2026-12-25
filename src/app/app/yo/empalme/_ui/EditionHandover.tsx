import type { myEditionHandovers } from "@/modules/permanence";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { saveEditionHandoverAction } from "../actions";

/** El empalme de un cargo en la mesa de un macroevento (ADR-197): lo recibido y lo que entrega. */
export function EditionHandover({
  handover,
}: {
  handover: Awaited<ReturnType<typeof myEditionHandovers>>[number];
}) {
  const [, handsOver, receives, submit] = tList("T-5139");
  const key = `${handover.editionId}-${handover.roleCode}`;
  return (
    <article
      aria-labelledby={`macro-${key}`}
      className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-4"
    >
      <h3 id={`macro-${key}`} className="font-semibold">
        {handover.roleLabel} · {handover.editionLabel}
      </h3>
      {handover.received && handover.receivedLabel ? (
        <details>
          <summary className="cursor-pointer">
            {receives.replace("{edición}", handover.receivedLabel)}
          </summary>
          <dl className="mt-2 flex flex-col gap-1 text-sm">
            {handover.received.answers
              .filter((answer) => answer.answer.length > 0)
              .map((answer) => (
                <div key={answer.question}>
                  <dt className="font-semibold">{answer.question}</dt>
                  <dd className="m-0 whitespace-pre-line">{answer.answer}</dd>
                </div>
              ))}
          </dl>
        </details>
      ) : null}
      {handover.closed ? null : (
        <ActionForm action={saveEditionHandoverAction} className="flex flex-col gap-3">
          <p className="m-0 text-sm text-tinta-secundaria">
            {handsOver.replace("{edición}", handover.editionLabel)}
          </p>
          <input type="hidden" name="editionId" value={handover.editionId} />
          <input type="hidden" name="roleCode" value={handover.roleCode} />
          {handover.questions.map((question, index) => (
            <label key={question} htmlFor={`macro-${key}-${index}`} className="flex flex-col gap-1">
              <span className="font-semibold">{question}</span>
              <textarea
                id={`macro-${key}-${index}`}
                name="answers"
                rows={3}
                maxLength={4000}
                defaultValue={
                  handover.entry?.answers.find((answer) => answer.question === question)?.answer ??
                  ""
                }
                className="rounded-xl border border-borde bg-fondo p-3 text-sm"
              />
            </label>
          ))}
          <AdminSubmitButton type="submit" className="boton-primario self-start">
            {submit}
          </AdminSubmitButton>
        </ActionForm>
      )}
    </article>
  );
}
