import type { Metadata } from "next";
import { requireStepUp } from "@/app/_lib/actor";
import { single, withQuery } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { closingSummary, getTermStanding } from "@/modules/participation";
import { inPlayTotals, listMatchesInPlay } from "@/modules/predictions";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { PanelForm } from "../_kit/PanelForm";
import { StatCard } from "../_kit/StatCard";
import { StandingBoards } from "./_ui/StandingBoards";
import { closeTermAction } from "./actions";

export const metadata: Metadata = { title: tList("T-561")[4] };

type Summary = Awaited<ReturnType<typeof closingSummary>>;
type MatchesInPlay = Awaited<ReturnType<typeof listMatchesInPlay>>;

/** ADMIN no maneja los pronósticos: aquí ve qué partidos faltan y a quién pedírselo o a quién designar. */
async function PredictionsInPlay({ matches }: { matches: MatchesInPlay }) {
  const current = await getCurrentTerm();
  const [noTerm, toTerms] = tList("T-6062");
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-borde bg-fondo px-4 py-3">
      <p>{t("T-6059", inPlayTotals(matches))}</p>
      {current ? (
        <Link
          href={withQuery("/admin/permanencia/grupos", {
            kind: "WORK_COMMITTEE",
            termId: current.id,
          })}
          className="self-start underline"
        >
          {tList("T-6060")[1]}
        </Link>
      ) : (
        <p>
          {noTerm}{" "}
          <Link href="/admin/terminos" className="underline">
            {toTerms}
          </Link>
        </p>
      )}
      <ul className="flex list-none flex-col gap-1 p-0">
        {matches.map((match) => (
          <li key={match.id}>
            {t("T-6061", {
              partido: match.title,
              fecha: formatDateTime(match.startsAt),
              n: match.tickets,
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClosingState({
  term,
  summary,
  inPlay,
  base,
}: {
  term: { id: string; pointsClosedAt: Date | null };
  summary: Summary;
  inPlay: MatchesInPlay;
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
  if (inPlay.length > 0) return <PredictionsInPlay matches={inPlay} />;
  return (
    <Link href={`${base}&accion=cerrar`} className="boton-calido self-start">
      {t("T-647")}
    </Link>
  );
}

export default async function ClosingPage({ searchParams }: PageProps<"/admin/cierre">) {
  const actor = await requireAdminActor("/admin/cierre");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-644", { término: "" })} />;
  const base = `/admin/cierre?termId=${term.id}`;
  const closing = single(search.accion) === "cerrar" && !term.pointsClosedAt;
  if (closing) requireStepUp(actor, `${base}&accion=cerrar`);
  const [summary, standing, inPlay] = await Promise.all([
    closingSummary(term.id),
    getTermStanding(term.id),
    listMatchesInPlay(term.id),
  ]);
  const [openOccasions, pendingCheckIns, members, points] = tList("T-645");
  const [pendingChallenges, reservedRewards] = tList("T-2563");
  const [challengesCompleted, boostPoints] = tList("T-2594");
  const cards: [string, number | undefined][] = [
    [openOccasions, summary.openOccasions],
    [pendingCheckIns, summary.pendingCheckIns],
    [members, summary.membersWithPoints],
    [points, summary.pointsAwarded],
    [pendingChallenges, summary.pendingParticipations],
    [reservedRewards, summary.reservedRewards],
    [tList("T-6060")[0], inPlayTotals(inPlay).n],
    [challengesCompleted, standing?.stats.challengesCompleted],
    [boostPoints, standing?.stats.boostPoints],
  ];
  const blocked =
    summary.openOccasions + summary.pendingParticipations + summary.reservedRewards > 0 ||
    inPlay.length > 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-644", { término: term.code })}</h1>
          <DoneNotice>{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <TermFilter action="/admin/cierre" term={term} terms={terms} />
      </header>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) =>
          value === undefined ? null : <StatCard key={label} label={label} value={value} />,
        )}
      </dl>
      <ClosingState term={term} summary={summary} inPlay={inPlay} base={base} />
      {standing ? <StandingBoards standing={standing} /> : null}
      {closing && !blocked ? (
        <PanelForm
          title={t("T-647")}
          closeHref={base}
          action={closeTermAction}
          submit={t("T-647")}
          warm
          hidden={{ termId: term.id }}
        >
          <p>{t("T-163", { término: term.code })}</p>
        </PanelForm>
      ) : null}
    </div>
  );
}
