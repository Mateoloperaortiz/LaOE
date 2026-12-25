import { createId } from "@paralleldrive/cuid2";
import { TextAreaField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { QuoteAccess, QuoteBoardData } from "@/modules/finance";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { namedOptions } from "@/shared/admin-kit/options";
import { t, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { sendQuoteAction } from "./actions";
import { QuotePicker } from "./QuotePicker";

export function QuoteEditor({
  access,
  options,
  previous,
  selected,
  back,
  cancelHref,
}: {
  access: QuoteAccess;
  options: QuoteBoardData["options"];
  previous: QuoteBoardData["quotes"][number] | undefined;
  selected: { committee: string; event: string; line: string };
  back: string;
  cancelHref: string;
}) {
  const [committee, event, line] = tList("T-5668");
  const [supplier, concept, amount, support] = tList("T-5670");
  const [send, correct, edit] = tList("T-5677");
  const committees = namedOptions(access.committees.filter((c) => c.canSubmit));
  const events = options.map((e) => ({
    committeeId: e.committeeId,
    value: e.id,
    label: `${e.title} · ${formatDay(e.eventOn)}`,
    lines: e.lines.map((l) => ({
      value: l.id,
      label: [l.name, l.budget].filter(Boolean).join(" · "),
    })),
  }));
  return (
    <section className="grid min-w-0 gap-4">
      <h2>{previous ? edit : t("T-5669")}</h2>
      <RecordForm
        action={sendQuoteAction.bind(null, createId())}
        hidden={{ back }}
        className="grid min-w-0 gap-4"
      >
        {previous ? (
          <>
            <HiddenFields
              values={{
                committeeId: previous.committeeId,
                eventId: previous.eventId,
                lineId: previous.lineId,
                previousId: previous.id,
              }}
            />
            <p className="font-semibold">
              {previous.eventTitle} · {previous.line}
            </p>
            <p className="text-sm text-tinta-suave">{t("T-5680")}</p>
            {previous.reviews
              .filter((r) => r.feedback === "CHANGES")
              .map((row) => (
                <p
                  key={row.id}
                  className="whitespace-pre-wrap rounded-control bg-aviso-fondo p-3 text-estado-tinta"
                >
                  {row.note}
                </p>
              ))}
          </>
        ) : (
          <div className="grid min-w-0 gap-4 lg:grid-cols-3">
            <QuotePicker
              committees={committees}
              events={events}
              labels={[committee, event, line]}
              selected={selected}
              empty={t("T-5711")}
            />
          </div>
        )}
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <TextField
            id="supplier"
            label={supplier}
            name="supplier"
            required
            minLength={2}
            maxLength={200}
            defaultValue={previous?.supplier}
          />
          <TextField
            id="amount"
            label={amount}
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            max="9999999999.99"
            required
            defaultValue={previous?.amount}
          />
        </div>
        <TextAreaField
          id="concept"
          label={concept}
          name="concept"
          rows={2}
          required
          minLength={2}
          maxLength={500}
          defaultValue={previous?.concept}
        />
        <TextField
          id="supportUrl"
          label={support}
          help={t("T-5671")}
          name="supportUrl"
          type="url"
          autoComplete="off"
          required
          maxLength={4096}
          defaultValue={previous?.supportUrl}
        />
        <div className="flex flex-wrap gap-3">
          <AdminSubmitButton className="boton-primario">
            {previous ? correct : send}
          </AdminSubmitButton>
          <Link href={cancelHref} className="boton-secundario">
            {t("T-5707")}
          </Link>
        </div>
      </RecordForm>
    </section>
  );
}
