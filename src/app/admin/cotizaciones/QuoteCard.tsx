import { withQuery } from "@/app/_lib/search";
import { TextAreaField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { RequiredSelect } from "@/app/admin/_kit/RequiredSelect";
import {
  QUOTE_FEEDBACK,
  QUOTE_REVIEWERS,
  QUOTE_STATES,
  type QuoteAccess,
  type QuoteBoardData,
  quoteSupportUrl,
} from "@/modules/finance";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { optionsOf } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { formatExactMoney } from "@/shared/lib/money";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowUpRightIcon } from "@/shared/ui/icons/ArrowUpRightIcon";
import { QUOTES_PATH } from "./access";
import { reviewQuoteAction } from "./actions";

type Quote = QuoteBoardData["quotes"][number];
const roles = tLabels("T-5664", QUOTE_REVIEWERS);
const feedback = tLabels("T-5665", QUOTE_FEEDBACK);
const states = tLabels("T-5663", QUOTE_STATES);

function Version({
  item,
  previous = false,
}: {
  item: Quote["history"][number];
  previous?: boolean;
}) {
  const href = quoteSupportUrl(item.supportUrl);
  return (
    <div className="grid min-w-0 gap-3">
      {previous ? (
        <p className="font-semibold">
          {item.supplier} · {formatExactMoney(item.amount)}
        </p>
      ) : null}
      <p>{item.concept}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            className="inline-flex min-h-11 items-center gap-1"
          >
            {t("T-5672")}
            <ArrowUpRightIcon size={17} />
          </a>
        ) : (
          <span>{t("T-5715")}</span>
        )}
        {!previous ? (
          <Link
            href={withQuery(QUOTES_PATH, { vista: "proveedores", desde: item.id })}
            className="inline-flex min-h-11 items-center"
          >
            {t("T-5686")}
          </Link>
        ) : null}
        <span className="text-tinta-suave">
          {t("T-5684", { n: item.version })} · {formatDateTime(item.submittedAt)}
        </span>
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        {QUOTE_REVIEWERS.map((role) => {
          const entry = item.reviews.find((r) => r.role === role);
          if (!entry && previous) return null;
          return (
            <div key={role} className="min-w-0">
              {entry ? (
                <>
                  <p className="font-semibold">
                    {roles[role]} · {feedback[entry.feedback]}
                  </p>
                  <p className="my-1 whitespace-pre-wrap">{entry.note}</p>
                  <p className="text-tinta-suave">{formatDateTime(entry.createdAt)}</p>
                </>
              ) : (
                <p className="text-tinta-suave">{t("T-5683", { rol: roles[role] })}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function QuoteCard({
  item,
  committee,
  actorId,
  back,
  expanded,
  canEdit,
}: {
  item: Quote;
  committee: QuoteAccess["committees"][number];
  actorId: string;
  back: string;
  expanded: boolean;
  canEdit: boolean;
}) {
  const [open, outcome, observations, save] = tList("T-5678");
  const [, , edit, history] = tList("T-5677");
  const role = committee.reviewRole;
  const canReview =
    role &&
    item.submittedById !== actorId &&
    !item.reviews.some((r) => r.role === role || r.authorId === actorId);
  const reviewHref = withQuery(back, { revision: item.id });
  return (
    <article className="grid min-w-0 gap-3 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>{item.supplier}</h3>
        <span className="rounded-control bg-relleno px-3 py-1 text-sm font-medium">
          {states[item.state]}
        </span>
        <strong className="text-lg text-titulo tabular-nums sm:ml-auto">
          {formatExactMoney(item.amount)}
        </strong>
      </div>
      <Version item={item} />
      {canReview ? (
        <details className="group" open={expanded}>
          <summary className="cursor-pointer py-2 font-semibold text-enlace">
            {open} · {roles[role]}
          </summary>
          <RecordForm
            action={reviewQuoteAction}
            hidden={{ back: reviewHref, committeeId: committee.id, quoteId: item.id }}
            className="grid min-w-0 gap-4 pt-2"
          >
            <RequiredSelect
              id={`feedback-${item.id}`}
              label={outcome}
              name="feedback"
              defaultValue=""
              options={optionsOf(QUOTE_FEEDBACK, feedback)}
            />
            <TextAreaField
              id={`note-${item.id}`}
              label={observations}
              help={t("T-5679")}
              name="note"
              rows={3}
              required
              minLength={2}
              maxLength={1500}
            />
            <AdminSubmitButton className="boton-primario justify-self-start">
              {save}
            </AdminSubmitButton>
          </RecordForm>
        </details>
      ) : null}
      {canEdit ? (
        <Link
          className="boton-secundario justify-self-start"
          href={withQuery(back, { editar: item.id })}
        >
          {edit}
        </Link>
      ) : null}
      {item.history.length ? (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold">{history}</summary>
          {item.history.map((previous) => (
            <div className="mt-2 rounded-control bg-fondo-suave p-4" key={previous.id}>
              <Version item={previous} previous />
            </div>
          ))}
        </details>
      ) : null}
    </article>
  );
}
