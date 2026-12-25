import type { Metadata } from "next";
import { requireStepUp } from "@/app/_lib/actor";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import {
  gamificationOverview,
  getReconciliationRun,
  listReconciliationRuns,
  loadGamificationSettings,
} from "@/modules/participation";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { CheckIcon } from "@/shared/ui/icons/CheckIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { Reconciliation } from "./_ui/Reconciliation";

// Panel de la gamificación (ADR-067).

export const metadata: Metadata = { title: tList("T-2405")[0] };

export default async function GamificationPage({ searchParams }: PageProps<"/admin/gamificacion">) {
  const actor = await requireAdminActor("/admin/gamificacion");
  const search = await searchParams;
  const action = single(search.accion);
  const error = single(search.error);
  if (action === "aplicar") {
    requireStepUp(actor, "/admin/gamificacion?accion=aplicar");
  }
  const [{ terms, term }, settings, runs] = await Promise.all([
    resolveTerm(search.termId),
    loadGamificationSettings(),
    listReconciliationRuns(10),
  ]);
  if (!term) return <NoTerms title={tList("T-2405")[0]} />;
  const overview = await gamificationOverview(term.id);
  const runId = single(search.corrida);
  const selected = runId ? await getReconciliationRun(runId) : null;
  const [yes, no] = tList("T-2670");
  const indicators = tList("T-2555");
  const [, challenges, review, campaigns, badges, limits] = tList("T-2404");
  const [jobs, ledger, closing] = tList("T-2583");
  const sections = [
    [`/admin/gamificacion/retos?termId=${term.id}`, challenges],
    ["/admin/gamificacion/revision", review],
    [`/admin/gamificacion/campanas?termId=${term.id}`, campaigns],
    [`/admin/gamificacion/insignias?termId=${term.id}`, badges],
    ["/admin/gamificacion/limites", limits],
  ] as const;
  const related = [
    ["/admin/sistema/jobs", jobs],
    ["/admin/ledger", ledger],
    ["/admin/cierre", closing],
  ] as const;
  const cards: Array<[string, string]> = [
    [indicators[0], String(overview.uniqueParticipants)],
    [indicators[1], String(overview.pendingSubmissions)],
    [indicators[2], `${overview.reservedRewards.count} · ${overview.reservedRewards.points}`],
    [indicators[3], `${overview.grantedRewards.count} · ${overview.grantedRewards.points}`],
    [indicators[4], String(overview.boostersUsed)],
    [indicators[5], String(overview.processingErrors)],
  ];

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{tList("T-2405")[0]}</h1>
          <p className="text-sm text-tinta-suave">
            {t("T-2552")}: {settings.enabled ? <CheckIcon label={yes} /> : <XIcon label={no} />} ·{" "}
            {term.code}
          </p>
        </div>
        <TermFilter action="/admin/gamificacion" term={term} terms={terms} />
      </header>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col gap-1 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
          >
            <dt className="eyebrow text-xs">{label}</dt>
            <dd className="font-display text-display-lg leading-none tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label={t("T-2403")} className="flex flex-wrap gap-3">
        {sections.map(([href, label]) => (
          <Link key={href} href={href} className="boton-secundario">
            {label}
          </Link>
        ))}
        {related.map(([href, label]) => (
          <Link key={href} href={href} className="underline">
            {label}
          </Link>
        ))}
      </nav>

      <Reconciliation
        runs={runs}
        selected={selected}
        confirming={action === "aplicar"}
        error={error === "T-260" ? t("T-260") : error}
      />
    </div>
  );
}
