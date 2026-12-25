import type { ReactNode } from "react";
import { BRAND_UPDATES, type getBrandCommitment } from "@/modules/crm";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { updateBrandAction } from "./actions";

type RecordView = NonNullable<Awaited<ReturnType<typeof getBrandCommitment>>>;
const entries = tLabels("T-5564", BRAND_UPDATES);
const [committee, brand, , , external, signature, content, channel, due, marketing, liaison] =
  tList("T-5566");
const [brief, free] = tList("T-5568");
const [
  history,
  start,
  deliver,
  confirm,
  changes,
  add,
  note,
  adjustments,
  link,
  piece,
  none,
  open,
  created,
] = tList("T-5569");
const [summary, share] = tList("T-5581");
const [contract] = tList("T-5582");

function Context({ row, kind }: { row: RecordView; kind: (typeof BRAND_UPDATES)[number] }) {
  return (
    <>
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="revision" value={row.revision} />
      <input type="hidden" name="kind" value={kind} />
    </>
  );
}

function NextStep({ row }: { row: RecordView }) {
  if (row.allowed.START)
    return (
      <form action={updateBrandAction}>
        <Context row={row} kind="START" />
        <Button type="submit" className="max-sm:w-full">
          {start}
        </Button>
      </form>
    );
  if (row.allowed.DELIVER)
    return (
      <form action={updateBrandAction} className="grid gap-3">
        <Context row={row} kind="DELIVER" />
        <Field id="evidenceUrl" label={link} help={t("T-5570")}>
          <TextInput
            type="url"
            id="evidenceUrl"
            name="evidenceUrl"
            pattern="https://.+"
            required={!row.pieces.length}
            maxLength={2048}
          />
        </Field>
        {row.pieces.length > 0 && (
          <Field id="creativeId" label={piece}>
            <Select name="creativeId" id="creativeId" defaultValue="">
              <option value="">{none}</option>
              {row.pieces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} · {item.publishedOn}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Button type="submit" className="sm:justify-self-start">
          {deliver}
        </Button>
      </form>
    );
  if (row.allowed.CONFIRM)
    return (
      <div className="grid gap-3">
        <form action={updateBrandAction}>
          <Context row={row} kind="CONFIRM" />
          <Button type="submit" className="max-sm:w-full">
            {confirm}
          </Button>
        </form>
        <details>
          <summary className="cursor-pointer py-3 font-semibold text-enlace">{changes}</summary>
          <form action={updateBrandAction} className="grid gap-3">
            <Context row={row} kind="REQUEST_CHANGES" />
            <Field id="changes" label={adjustments}>
              <TextArea id="changes" name="body" maxLength={2000} required />
            </Field>
            <Button type="submit" variant="secundaria" className="sm:justify-self-start">
              {changes}
            </Button>
          </form>
        </details>
      </div>
    );
  return null;
}

function UpdateHistory({ row }: { row: RecordView }) {
  return (
    <section
      className="grid min-w-0 content-start gap-4 rounded-tarjeta bg-superficie p-4 sm:p-5"
      aria-labelledby="seguimiento"
    >
      <h2 id="seguimiento">{history}</h2>
      <form action={updateBrandAction} className="grid gap-2">
        <Context row={row} kind="NOTE" />
        <Field id="note" label={note}>
          <TextArea name="body" id="note" maxLength={2000} rows={2} required />
        </Field>
        <Button type="submit" variant="secundaria" className="justify-self-end">
          {add}
        </Button>
      </form>
      <ol className="m-0 grid list-none divide-y divide-linea-tenue p-0">
        {row.history.map((entry) => (
          <li key={entry.id} className="grid gap-1 py-3">
            <strong className="font-semibold text-titulo">{entries[entry.kind]}</strong>
            <span className="text-secundario text-tinta-secundaria">
              {entry.author} · {formatDateTime(entry.createdAt)}
            </span>
            {entry.body && <p className="whitespace-pre-wrap">{entry.body}</p>}
            {entry.piece && (
              <p>
                {piece} · {entry.piece}
              </p>
            )}
            {entry.evidenceUrl && (
              <a
                href={entry.evidenceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center text-enlace underline underline-offset-4"
              >
                {open}
              </a>
            )}
          </li>
        ))}
        <li className="grid gap-1 py-3">
          <strong className="font-semibold text-titulo">{created}</strong>
          <span className="text-secundario text-tinta-secundaria">
            {row.creator} · {formatDateTime(row.createdAt)}
          </span>
        </li>
      </ol>
    </section>
  );
}

export function CommitmentDetail({ row, status }: { row: RecordView; status: ReactNode }) {
  const date = (key: string) => formatDate(new Date(`${key}T12:00:00Z`));
  const instructions = row.freeRein ? free : row.requirements;
  const fields = [
    [due, date(row.dueOn)],
    [channel, row.channel],
    [marketing, row.marketing],
    [liaison, row.liaison],
    [row.contractId ? contract : external, row.contract ?? row.agreementRef],
    [signature, date(row.signedOn)],
  ];
  // Solo los datos acordados. No se copian al resumen identificadores, expedientes ni notas internas.
  const publicSummary = [
    [brand, row.brand],
    [committee, row.committee],
    [content, row.title],
    [channel, row.channel],
    [due, date(row.dueOn)],
    [brief, instructions],
  ]
    .map((parts) => parts.join(" · "))
    .join("\n");
  return (
    <div className="grid min-w-0 gap-5 [overflow-wrap:anywhere]">
      <ScreenHeader
        title={row.title}
        description={`${row.brand} · ${row.committee}`}
        actions={status}
      />
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section
          className="grid min-w-0 gap-4 rounded-tarjeta bg-superficie p-4 sm:p-5"
          aria-labelledby="brief"
        >
          <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
            {fields.map(([key, value]) => (
              <div key={key} className="grid content-start gap-1">
                <dt className="text-secundario text-tinta-secundaria">{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-2 border-t border-linea-tenue pt-4">
            <h2 id="brief">{brief}</h2>
            <p className="whitespace-pre-wrap">{instructions}</p>
          </div>
          <details>
            <summary className="cursor-pointer py-3 font-semibold text-enlace">{summary}</summary>
            <TextArea rows={7} readOnly aria-label={summary} value={publicSummary} />
            <p className="mt-2 text-secundario text-tinta-secundaria">{share}</p>
          </details>
          <NextStep row={row} />
        </section>
        <UpdateHistory row={row} />
      </div>
    </div>
  );
}
