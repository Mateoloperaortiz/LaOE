import { createId } from "@paralleldrive/cuid2";
import type { QuoteWorkspace } from "@/modules/finance";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { sendQuoteAction } from "./actions";
import { QuotePicker } from "./QuotePicker";

export function QuoteEditor({
  data,
  previous,
  selected,
  back,
  cancel,
}: {
  data: QuoteWorkspace;
  previous: QuoteWorkspace["quotes"][number] | undefined;
  selected: { committee: string; event: string; line: string };
  back: string;
  cancel: string;
}) {
  const [committee, event, line] = tList("T-5668");
  const [supplier, concept, amount, support] = tList("T-5670");
  const [send, correct, edit] = tList("T-5677");
  const committees = data.access.committees
    .filter((c) => c.canSubmit)
    .map(({ id, name }) => ({ id, name }));
  const events = data.options.map((e) => ({
    committeeId: e.committeeId,
    id: e.id,
    label: `${e.title} · ${formatDate(new Date(`${e.eventOn}T12:00:00Z`))}`,
    lines: e.lines.map((l) => ({
      id: l.id,
      label: [l.name, l.budget].filter(Boolean).join(" · "),
    })),
  }));
  return (
    <section className="grid min-w-0 gap-4">
      <h2>{previous ? edit : t("T-5669")}</h2>
      <ActionForm action={sendQuoteAction.bind(null, createId())} className="grid min-w-0 gap-4">
        <AdminFormBody>
          <input type="hidden" name="back" value={back} />
          {previous ? (
            <>
              <input type="hidden" name="committeeId" value={previous.committeeId} />
              <input type="hidden" name="eventId" value={previous.eventId} />
              <input type="hidden" name="lineId" value={previous.lineId} />
              <input type="hidden" name="previousId" value={previous.id} />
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
            <Campo id="supplier" label={supplier}>
              <input
                id="supplier"
                name="supplier"
                required
                minLength={2}
                maxLength={200}
                defaultValue={previous?.supplier}
                className={inputClass}
              />
            </Campo>
            <Campo id="amount" label={amount}>
              <input
                id="amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                max="9999999999.99"
                required
                defaultValue={previous?.amount}
                className={inputClass}
              />
            </Campo>
          </div>
          <Campo id="concept" label={concept}>
            <textarea
              id="concept"
              name="concept"
              rows={2}
              required
              minLength={2}
              maxLength={500}
              defaultValue={previous?.concept}
              className={inputClass}
            />
          </Campo>
          <Campo id="supportUrl" label={support} help={t("T-5671")}>
            <input
              id="supportUrl"
              name="supportUrl"
              type="url"
              autoComplete="off"
              required
              maxLength={4096}
              defaultValue={previous?.supportUrl}
              className={inputClass}
            />
          </Campo>
          <div className="flex flex-wrap gap-3">
            <AdminSubmitButton className="boton-primario">
              {previous ? correct : send}
            </AdminSubmitButton>
            <Link href={cancel} className="boton-secundario">
              {t("T-5707")}
            </Link>
          </div>
        </AdminFormBody>
      </ActionForm>
    </section>
  );
}
