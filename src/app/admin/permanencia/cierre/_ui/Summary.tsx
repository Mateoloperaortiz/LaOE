import type { listClosingRows } from "@/modules/permanence";
import type { TermRow } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

export type ClosingSummary = Awaited<ReturnType<typeof listClosingRows>>["summary"];

/** Por qué el cierre no se puede tocar: ya se aplicó o los puntos siguen abiertos. */
export function ClosingStatus({ term, summary }: { term: TermRow; summary: ClosingSummary }) {
  if (term.permanenceClosedAt) {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-oe-yellow-soft px-4 py-3 text-oe-navy">
        <p className="font-semibold">
          {t("T-808", { término: term.code, fecha: formatDateTime(term.permanenceClosedAt) })}
        </p>
        <p>{t("T-810", { n: summary.applied, m: summary.toApply })}</p>
      </div>
    );
  }
  if (term.pointsClosedAt) return null;
  return (
    <p className="rounded-xl border border-borde bg-fondo px-4 py-3">
      {t("T-799", { término: term.code })}{" "}
      <Link href={`/admin/cierre?termId=${term.id}`} className="underline">
        {tList("T-561")[4]}
      </Link>
    </p>
  );
}

export function SummaryCards({ summary }: { summary: ClosingSummary }) {
  const [people, continues, probation, exitCommittee, exitOe, undecided, pending] = tList("T-800");
  const cards: Array<[string, number]> = [
    [people, summary.people],
    [continues, summary.continues],
    [probation, summary.probation],
    [exitCommittee, summary.exitCommittee],
    [exitOe, summary.exitOe],
    [undecided, summary.undecided],
    [pending, summary.pendingEvaluations],
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map(([label, value]) => (
        <div
          key={label}
          className="flex flex-col gap-1 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
        >
          <dt className="eyebrow text-xs">{label}</dt>
          <dd className="font-display text-display-lg leading-none">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
