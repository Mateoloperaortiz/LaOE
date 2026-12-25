import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { LEAGUE_TIERS, myLeague } from "@/modules/participation";
import { SuccessMoment } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PageHeader } from "../../_ui/PageHeader";
import { Section } from "../../_ui/Section";

// La tabla solo trae a quienes tienen la actividad prendida (ADR-175). La `clave` del momento de marca
// lleva la semana para que vibre una sola vez por ascenso.

export const metadata: Metadata = { title: tList("T-4982")[0] };

export default async function LeaguePage() {
  const actor = await requireActor("/app/juegos/liga");
  const league = await myLeague(actor.personId);
  const [title, howToEnter, tableTitle, howToClimb] = tList("T-4982");
  const tiers = tLabels("T-4983", LEAGUE_TIERS);
  if (!league) {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <h1 className="titulo-pantalla">{title}</h1>
        <p>{howToEnter}</p>
        <Link href="/app/ajustes#comunidad" className="boton-primario self-start">
          {tList("T-4965")[0]}
        </Link>
      </div>
    );
  }
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader
        title={
          <>
            {title} · {tiers[league.tier]}
          </>
        }
        intro={
          <>
            {t("T-4985", { n: league.myPoints })} · {howToClimb}
          </>
        }
      />
      {league.promoted ? (
        <section aria-live="polite" className="flex flex-col items-start gap-2">
          <p className="text-display-md">{t("T-4984", { liga: tiers[league.tier] ?? "" })}</p>
          <SuccessMoment momentKey={`liga:${league.weekStart}`} />
        </section>
      ) : null}
      <Section id="liga-tabla" title={tableTitle}>
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          {league.table.map((row, index) => (
            <li
              key={row.personId}
              className="flex items-center justify-between gap-3 rounded-control px-3 py-2"
              data-yo={row.me ? "true" : undefined}
              aria-current={row.me ? "true" : undefined}
            >
              <span className="flex items-center gap-3">
                <span className="w-6 text-right tabular-nums text-tinta-secundaria">
                  {index + 1}
                </span>
                <span className={row.me ? "font-semibold" : undefined}>{row.name}</span>
              </span>
              <span className="tabular-nums">{row.points}</span>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}
