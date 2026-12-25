import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
import { closingSummary, getTermStanding } from "@/modules/participation";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { PanelForm } from "../_kit/PanelForm";
import { StatCard } from "../_kit/StatCard";
import { StandingBoards } from "./_ui/StandingBoards";
import { closeTermAction } from "./actions";

// Cierre del término para GH (ADR-004, ADR-035): resumen, bloqueo por ocasiones abiertas, cierre
// con step-up y el standing congelado.

export const metadata: Metadata = { title: tList("T-561")[4] };

type Summary = Awaited<ReturnType<typeof closingSummary>>;

/** Ya cerrado, lo que todavía bloquea el cierre, o el botón para cerrarlo. */
function ClosingState({
  term,
  summary,
  base,
}: {
  term: { id: string; pointsClosedAt: Date | null };
  summary: Summary;
  base: string;
}) {
  if (term.pointsClosedAt) {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-oe-yellow-soft px-4 py-3 text-oe-navy">
        <p className="font-semibold">
          {t("T-648", { fecha: formatDateTime(term.pointsClosedAt) })}
        </p>
        <Link href={`/admin/permanencia/cierre?termId=${term.id}`} className="underline">
          {t("T-815")}
        </Link>
      </div>
    );
  }
  if (summary.openOccasions > 0) {
    return (
      <p className="rounded-xl border border-borde bg-fondo px-4 py-3">
        {t("T-646", { n: summary.openOccasions })}{" "}
        <Link href={`/admin/ocasiones?termId=${term.id}&status=OPEN`} className="underline">
          {tList("T-561")[0]}
        </Link>
      </p>
    );
  }
  if (summary.pendingParticipations > 0 || summary.reservedRewards > 0) {
    return (
      <p className="rounded-xl border border-borde bg-fondo px-4 py-3">
        {t("T-2562", {
          n: summary.pendingParticipations,
          m: summary.reservedRewards,
        })}{" "}
        <Link href="/admin/gamificacion/revision" className="underline">
          {tList("T-2404")[2]}
        </Link>
      </p>
    );
  }
  return (
    <Link href={`${base}&accion=cerrar`} className="boton-calido self-start">
      {t("T-647")}
    </Link>
  );
}

export default async function CierrePage({ searchParams }: PageProps<"/admin/cierre">) {
  const actor = await requireAdminActor("/admin/cierre");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-644", { término: "" })} />;
  const base = `/admin/cierre?termId=${term.id}`;
  const closing = single(search.accion) === "cerrar" && !term.pointsClosedAt;
  if (closing && !hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(`${base}&accion=cerrar`)}`);
  }
  const [summary, standing] = await Promise.all([
    closingSummary(term.id),
    getTermStanding(term.id),
  ]);
  const [openOccasions, pendingCheckIns, members, points] = tList("T-645");
  // Gamificación (ADR-067): lo que bloquea el cierre y las cifras del standing.
  const [pendingChallenges, reservedRewards] = tList("T-2563");
  const [challengesCompleted, boostPoints] = tList("T-2594");
  const cards: [string, number | undefined][] = [
    [openOccasions, summary.openOccasions],
    [pendingCheckIns, summary.pendingCheckIns],
    [members, summary.membersWithPoints],
    [points, summary.pointsAwarded],
    [pendingChallenges, summary.pendingParticipations],
    [reservedRewards, summary.reservedRewards],
    [challengesCompleted, standing?.stats.challengesCompleted],
    [boostPoints, standing?.stats.boostPoints],
  ];
  const blocked =
    summary.openOccasions + summary.pendingParticipations + summary.reservedRewards > 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-644", { término: term.code })}</h1>
          <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <TermFilter action="/admin/cierre" label={tList("T-570")[0]} term={term} terms={terms} />
      </header>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) =>
          value === undefined ? null : <StatCard key={label} label={label} value={value} />,
        )}
      </dl>
      <ClosingState term={term} summary={summary} base={base} />
      {standing ? <StandingBoards standing={standing} /> : null}
      {closing && !blocked ? (
        <PanelForm
          title={t("T-647")}
          closeHref={base}
          action={closeTermAction}
          submit={{ label: t("T-647"), look: "calido" }}
        >
          <input type="hidden" name="termId" value={term.id} />
          <p>{t("T-163", { término: term.code })}</p>
        </PanelForm>
      ) : null}
    </div>
  );
}
