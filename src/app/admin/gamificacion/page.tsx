import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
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

// Panel de la gamificación (ADR-067): indicadores del término y enlaces rápidos. El alta y el
// retiro manual de boosters viven en Insignias desde G-T5.

export const metadata: Metadata = { title: tList("T-2405")[0] };

export default async function GamificacionPage({ searchParams }: PageProps<"/admin/gamificacion">) {
  const actor = await requireAdminActor("/admin/gamificacion");
  const search = await searchParams;
  const accion = single(search.accion);
  const error = single(search.error);
  if (accion === "aplicar" && !hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent("/admin/gamificacion?accion=aplicar")}`);
  }
  const [{ terms, term }, settings, runs] = await Promise.all([
    resolveTerm(search.termId),
    loadGamificationSettings(),
    listReconciliationRuns(10),
  ]);
  if (!term) return <NoTerms title={tList("T-2405")[0]} />;
  const overview = await gamificationOverview(term.id);
  const corrida = single(search.corrida);
  const selected = corrida ? await getReconciliationRun(corrida) : null;
  const [yes, no] = tList("T-2670");
  const indicators = tList("T-2555");
  const [, retos, revision, campanas, insignias, limites] = tList("T-2404");
  const [jobs, ledger, cierre] = tList("T-2583");
  const sections = [
    [`/admin/gamificacion/retos?termId=${term.id}`, retos],
    ["/admin/gamificacion/revision", revision],
    [`/admin/gamificacion/campanas?termId=${term.id}`, campanas],
    [`/admin/gamificacion/insignias?termId=${term.id}`, insignias],
    ["/admin/gamificacion/limites", limites],
  ] as const;
  const related = [
    ["/admin/sistema/jobs", jobs],
    ["/admin/ledger", ledger],
    ["/admin/cierre", cierre],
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
        <TermFilter
          action="/admin/gamificacion"
          label={tList("T-2565")[0]}
          term={term}
          terms={terms}
        />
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
        confirming={accion === "aplicar"}
        error={error === "T-260" ? t("T-260") : error}
      />
    </div>
  );
}
