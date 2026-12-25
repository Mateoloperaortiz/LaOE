import { answerText } from "@/app/admin/_kit/answers";
import { TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { CALL_ENTRY_STATUSES, type listCallEntries } from "@/modules/crm";
import type { FormView } from "@/modules/forms";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { decideEntryAction } from "../actions";

type Entry = Awaited<ReturnType<typeof listCallEntries>>[number];

const TONE = {
  APPLIED: "sky",
  ACCEPTED: "amarillo",
  WAITLISTED: "paper",
  REJECTED: "naranja",
} as const satisfies Record<Entry["status"], string>;

/** Los inscritos por estado, primero los que esperan decisión. */
export function Entries({
  entries,
  form,
  room,
  isAdmin,
}: {
  entries: readonly Entry[];
  /** El formulario de la convocatoria, si pide respuestas. */
  form: FormView | null;
  /** Si queda cupo para aceptar. */
  room: boolean;
  isAdmin: boolean;
}) {
  const [heading, accepted, waitlisted, pending, rejected] = tList("T-1022");
  const sections = (
    [
      [pending, "APPLIED"],
      [waitlisted, "WAITLISTED"],
      [accepted, "ACCEPTED"],
      [rejected, "REJECTED"],
    ] as const
  )
    .map(([title, status]) => ({
      title,
      status,
      rows: entries.filter((entry) => entry.status === status),
    }))
    .filter((section) => section.rows.length > 0);

  return (
    <section aria-labelledby="inscritos" className="flex flex-col gap-6">
      <h2 id="inscritos" className="text-display-md">
        {heading} · {entries.length}
      </h2>
      <nav aria-label={heading} className="flex flex-wrap gap-2">
        {sections.map((section) => (
          <a
            key={section.status}
            href={`#entries-${section.status}`}
            className="rounded-lg border border-borde px-3 py-2 text-sm font-medium"
          >
            {section.title} · {section.rows.length}
          </a>
        ))}
      </nav>
      {entries.length === 0 ? <p className="text-tinta-suave">{t("T-1026")}</p> : null}
      {sections.map((section) => (
        <div
          key={section.status}
          id={`entries-${section.status}`}
          className="flex scroll-mt-24 flex-col gap-3"
        >
          <h3 className="eyebrow text-xs">
            {section.title} · {section.rows.length}
          </h3>
          <ul className="flex list-none flex-col gap-3 p-0">
            {section.rows.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
              >
                <EntrySummary entry={entry} isAdmin={isAdmin} />
                {form && entry.answers ? (
                  <EntryAnswers form={form} answers={entry.answers} />
                ) : null}
                <EntryDecision entry={entry} room={room} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!room ? <p className="text-sm text-tinta-suave">{t("T-1024")}</p> : null}
    </section>
  );
}

function EntrySummary({ entry, isAdmin }: { entry: Entry; isAdmin: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-col">
        <span className="font-semibold">{entry.fullName}</span>
        <span className="text-xs text-tinta-suave">
          {isAdmin ? `${entry.email} · ` : ""}
          {formatDateTime(entry.createdAt)}
          {entry.note ? ` · ${entry.note}` : ""}
        </span>
      </div>
      <Insignia fondo={TONE[entry.status]}>
        {tLabels("T-899", CALL_ENTRY_STATUSES)[entry.status] ?? entry.status}
      </Insignia>
    </div>
  );
}

function EntryAnswers({
  form,
  answers,
}: {
  form: FormView;
  answers: NonNullable<Entry["answers"]>;
}) {
  return (
    <dl className="grid gap-1 text-sm">
      {form.parsedFields.map((field) => (
        <div key={field.key} className="flex flex-wrap gap-2">
          <dt className="text-tinta-suave">{field.label}:</dt>
          <dd className="font-semibold">{answerText(answers[field.key])}</dd>
        </div>
      ))}
    </dl>
  );
}

function EntryDecision({ entry, room }: { entry: Entry; room: boolean }) {
  const [accept, reject, promote] = tList("T-1023");
  return (
    <RecordForm
      action={decideEntryAction}
      hidden={{ callId: entry.callId, entryId: entry.id }}
      className="flex flex-wrap items-end gap-2"
    >
      <TextField
        id={`nota-${entry.id}`}
        label={t("T-1031")}
        name="note"
        defaultValue={entry.note ?? ""}
      />
      {entry.status !== "ACCEPTED" ? (
        <AdminSubmitButton
          name="status"
          value="ACCEPTED"
          className="boton-calido min-h-10 px-4 py-2 text-sm"
          disabled={!room}
        >
          {entry.status === "WAITLISTED" ? promote : accept}
        </AdminSubmitButton>
      ) : null}
      {entry.status !== "REJECTED" ? (
        <AdminSubmitButton
          name="status"
          value="REJECTED"
          className="boton-secundario min-h-10 px-4 py-2 text-sm"
        >
          {reject}
        </AdminSubmitButton>
      ) : null}
    </RecordForm>
  );
}
