import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { loadPoints } from "@/app/_reads/points";
import { requireActor } from "@/modules/identity";
import { attendedRequired, requiredTotal } from "@/modules/participation";
import { BadgeUnlock } from "@/modules/participation/components/BadgeUnlock";
import { PresenceStreak } from "@/modules/participation/components/PresenceStreak";
import { Numeral } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { NoTerm } from "../_ui/NoTerm";
import { TermForm } from "../_ui/TermForm";
import { Vacio } from "../_ui/Vacio";
import { AssemblyList } from "./_ui/AssemblyList";
import { GamesInvite } from "./_ui/GamesInvite";
import { LevelCutoffs } from "./_ui/LevelCutoffs";
import { Movements } from "./_ui/Movements";
import { NextChallenge } from "./_ui/NextChallenge";
import { PointsSummary } from "./_ui/PointsSummary";
import { Rankings } from "./_ui/Rankings";
import { Rewards } from "./_ui/Rewards";
import { CommitteePodium } from "./CommitteePodium";
import { markSeenAction } from "./coleccion/actions";
import { unseenCards } from "./unseen-cards";

// GH Points en Mi OE (06-mapa-del-sitio.md, ADR-035): saldo, nivel, movimientos y los tableros del
// semestre (top 10 con nombres más el puesto propio).

export const metadata: Metadata = { title: t("T-080") };

export default async function GhPointsPage({ searchParams }: PageProps<"/app/gh-points">) {
  const actor = await requireActor("/app/gh-points");
  const search = await searchParams;
  const points = await loadPoints(actor.personId, single(search.semestre), single(search.tablero));
  if (!points) {
    return (
      <NoTerm title={t("T-080")}>
        <Link href="/app/juegos" className="boton-secundario">
          {t("T-2625")}
        </Link>
      </NoTerm>
    );
  }
  const { terms, term, board, balance, position, rewards, assemblies, committees, people } = points;

  return (
    <div className="flex flex-col gap-10">
      <BadgeUnlock unseen={unseenCards(points.unseen)} onSeen={markSeenAction} />
      <header className="flex flex-col gap-3">
        <h1 className="text-display-lg">{t("T-080")}</h1>
        {terms.length > 1 ? (
          <TermForm
            terms={terms}
            selected={term.id}
            action="/app/gh-points"
            look={{
              form: "flex items-center gap-2 text-sm",
              label: "eyebrow text-xs",
              select: "rounded-xl border-2 border-borde bg-fondo px-3 py-1",
              button: "boton-secundario min-h-8 px-3 py-1 text-sm",
            }}
          >
            <input type="hidden" name="tablero" value={board} />
          </TermForm>
        ) : null}
      </header>

      <PointsSummary term={term} total={balance} level={points.level}>
        <p className="mt-6 text-sm" data-puesto={position?.rank ?? ""}>
          {position?.rank
            ? `${t("T-559")}: ${t("T-540", { puesto: position.rank, total: position.of })}`
            : t("T-541")}
        </p>
      </PointsSummary>
      <PresenceStreak streak={points.streak} />

      {rewards.length > 0 ? (
        <Rewards
          rewards={rewards}
          total={balance}
          claimed={single(search.recompensa) === "1"}
          error={single(search.recompensa_error)}
        />
      ) : null}

      <LevelCutoffs cutoffs={points.cutoffs} />

      {points.showNextChallenge ? <NextChallenge card={points.nextChallenge} /> : null}

      {/* Los juegos viven en su propia sección (ADR-075); aquí queda el camino de vuelta. */}
      <GamesInvite />
      <Movements entries={points.entries} />
      <section aria-labelledby="asambleas" className="flex flex-col gap-4">
        <h2 id="asambleas" className="text-display-md">
          {t("T-544")}
        </h2>
        <p className="font-semibold">
          {t("T-545", {
            n: attendedRequired(assemblies.requirement, assemblies.compliance),
            total: requiredTotal(assemblies.requirement),
          })}
        </p>
        <AssemblyList assemblies={assemblies.assemblies} />
      </section>
      <Rankings termId={term.id} board={board}>
        {committees.length > 0 ? (
          <CommitteePodium key={term.id} entries={committees} />
        ) : people.length === 0 ? (
          <Vacio texto={t("T-542")} elemento="bucle" color="text-oe-blue" />
        ) : (
          <ol className="flex list-none flex-col gap-2 p-0">
            {people.map(({ rank, total, row }) => {
              const name = row.anonymized ? t("T-223") : row.name;
              const mine = row.personId === actor.personId;
              return (
                <li
                  key={`${rank}-${name}`}
                  aria-current={mine ? "true" : undefined}
                  className={`flex items-center gap-4 rounded-[var(--radius-cartel)] border border-borde p-3 ${mine ? "bg-oe-yellow-soft text-oe-navy" : "bg-fondo"}`}
                >
                  <Numeral
                    valor={rank}
                    className={`w-14 text-display-md ${mine ? "text-oe-navy" : "text-titulo"}`}
                  />
                  <span className="flex-1 text-lg font-semibold">{name}</span>
                  <span className="font-semibold tabular-nums">{String(total)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </Rankings>
    </div>
  );
}
