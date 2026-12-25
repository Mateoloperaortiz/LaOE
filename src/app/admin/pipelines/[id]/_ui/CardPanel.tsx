import type { ReactNode } from "react";
import { answerText } from "@/app/admin/_kit/answers";
import {
  type Option,
  SelectField,
  TaskFields,
  TextAreaField,
  TextField,
} from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { ResourcePanel } from "@/shared/admin-kit";
import { Dato, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { addCardNoteAction, createCardTaskAction, updateCardAction } from "../actions";
import type { Card, CardDetail } from "./card";

/** La tarjeta abierta: estado, respuesta que la creó, datos, notas y tareas del sujeto. */
export function CardPanel({
  pipelineId,
  card,
  detail,
  assignees,
  error,
  admission,
}: {
  pipelineId: string;
  card: Card;
  detail: CardDetail;
  assignees: readonly Option[];
  error: string;
  admission: ReactNode;
}) {
  const [answersTitle, notesTitle, tasksTitle, dataTitle] = tList("T-975");
  const ids = { pipelineId, cardId: card.id };
  return (
    <ResourcePanel
      title={card.title}
      closeHref={`/admin/pipelines/${pipelineId}`}
      closeLabel={t("T-291")}
    >
      <ErrorNotice look="box">{error}</ErrorNotice>
      <CardSummary card={card} />
      {admission}
      <CardAnswers title={answersTitle} detail={detail} />
      <PanelSection title={dataTitle}>
        <RecordForm action={updateCardAction} hidden={ids} className="flex flex-col gap-3">
          <CardFields card={card} assignees={assignees} />
        </RecordForm>
      </PanelSection>
      <PanelSection title={notesTitle}>
        <RecordForm action={addCardNoteAction} hidden={ids} className="flex flex-col gap-2">
          <NoteFields />
        </RecordForm>
        <Timeline items={detail.timeline} />
      </PanelSection>
      <PanelSection title={tasksTitle}>
        <TaskList tasks={detail.tasks} />
        <RecordForm action={createCardTaskAction} hidden={ids} className="flex flex-col gap-2">
          <TaskFields idPrefix="ct" assignees={assignees} />
          <AdminSubmitButton className="boton-secundario self-start">
            {t("T-251")}
          </AdminSubmitButton>
        </RecordForm>
      </PanelSection>
    </ResourcePanel>
  );
}

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="eyebrow text-xs">{title}</h3>
      {children}
    </section>
  );
}

function CardSummary({ card }: { card: Card }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Insignia fondo={card.stageIsWon ? "amarillo" : card.stageIsLost ? "paper" : "sky"}>
          {card.stageName}
        </Insignia>
        {card.closedAt ? (
          <Insignia fondo="paper">
            {tList("T-981")[2].replace("{fecha}", formatDate(card.closedAt))}
          </Insignia>
        ) : null}
        {card.pipelineKind === "ADMISSION" && card.stageIsLost ? (
          <span className="text-xs text-tinta-suave">{t("T-996")}</span>
        ) : null}
      </div>
      <dl className="grid gap-3">
        <Dato
          etiqueta={t("T-1055")}
          valor={
            <Link href={card.subjectHref} className="underline">
              {card.subjectName}
            </Link>
          }
        />
        {card.editionName ? <Dato etiqueta={tList("T-973")[2]} valor={card.editionName} /> : null}
      </dl>
    </>
  );
}

/** Lo que respondió en el formulario que creó la tarjeta, si vino de uno. */
function CardAnswers({
  title,
  detail: { submission, form },
}: {
  title: string;
  detail: CardDetail;
}) {
  if (!submission || !form) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="eyebrow text-xs">{title}</h3>
      <dl className="grid gap-2">
        {form.parsedFields.map((field) => (
          <Dato
            key={field.key}
            etiqueta={field.label}
            valor={answerText(submission.answers[field.key])}
          />
        ))}
      </dl>
      <Link
        href={`/admin/formularios/${submission.formId}/respuestas?ver=${submission.id}`}
        className="text-sm underline"
      >
        {t("T-946", { formulario: submission.formTitle })}
      </Link>
    </section>
  );
}

function CardFields({ card, assignees }: { card: Card; assignees: readonly Option[] }) {
  const [, , , title, owner, due] = tList("T-973");
  const [amount, counterpart] = tList("T-976");
  return (
    <>
      <TextField id="c-title" label={title} name="title" required defaultValue={card.title} />
      <SelectField
        id="c-owner"
        label={owner}
        name="ownerId"
        blank={t("T-1060")}
        options={assignees}
        defaultValue={card.ownerId ?? ""}
      />
      <TextField
        id="c-due"
        label={due}
        name="dueAt"
        type="datetime-local"
        defaultValue={card.dueAt ? utcToBogotaInput(card.dueAt) : ""}
      />
      {card.pipelineKind === "SPONSORSHIP" ? (
        <>
          <TextField
            id="c-amount"
            label={amount}
            name="amount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={card.amount ?? ""}
          />
          <TextAreaField
            id="c-counterpart"
            label={counterpart}
            name="counterpart"
            rows={3}
            defaultValue={
              typeof card.fields.counterpart === "string" ? card.fields.counterpart : ""
            }
          />
        </>
      ) : null}
      <AdminSubmitButton className="boton-secundario self-start">{t("T-253")}</AdminSubmitButton>
    </>
  );
}

function NoteFields() {
  const [addNote] = tList("T-456");
  return (
    <>
      <label htmlFor="c-note" className="sr-only">
        {addNote}
      </label>
      <textarea
        id="c-note"
        name="body"
        rows={3}
        required
        className={inputClass}
        placeholder={t("T-455")}
      />
      <AdminSubmitButton className="boton-secundario self-start">{addNote}</AdminSubmitButton>
    </>
  );
}

function Timeline({ items }: { items: CardDetail["timeline"] }) {
  if (items.length === 0) return <p className="text-sm text-tinta-suave">{t("T-457")}</p>;
  return (
    <ol className="flex list-none flex-col gap-2 p-0 text-sm">
      {items.map((item) => (
        <li key={item.id} className="border-borde border-t pt-2 first:border-t-0 first:pt-0">
          <p className="font-semibold">{item.summary}</p>
          <p className="text-xs text-tinta-suave">{formatDateTime(item.occurredAt)}</p>
        </li>
      ))}
    </ol>
  );
}

function TaskList({ tasks }: { tasks: CardDetail["tasks"] }) {
  if (tasks.length === 0) return <p className="text-sm text-tinta-suave">{t("T-1059")}</p>;
  return (
    <ul className="flex list-none flex-col gap-1 p-0 text-sm">
      {tasks.map((task) => (
        <li key={task.id} className={task.status === "DONE" ? "text-tinta-suave line-through" : ""}>
          {task.title}
          {task.dueAt ? ` · ${formatDate(task.dueAt)}` : ""}
        </li>
      ))}
    </ul>
  );
}
