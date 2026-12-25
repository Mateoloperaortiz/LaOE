import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import {
  assemblyStatusFor,
  attendedRequired,
  balanceFor,
  getPresenceStreak,
  levelCutoffsForTerm,
  levelFor,
  listEntriesFor,
  listRewardsFor,
  loadGamificationSettings,
  nextChallengeForMember,
  peopleBoards,
  rankCommittees,
  requiredTotal,
  unseenBadgesFor,
} from "@/modules/participation";
import { BadgeUnlock } from "@/modules/participation/components/BadgeUnlock";
import { PresenceStreak } from "@/modules/participation/components/PresenceStreak";
import { getMembershipRef, listCommitteesByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { Numeral } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { NoTerm } from "../_ui/NoTerm";
import { Section } from "../_ui/Section";
import { TermForm } from "../_ui/TermForm";
import { Vacio } from "../_ui/Vacio";
import { AssemblyList } from "./_ui/AssemblyList";
import { GamesInvite } from "./_ui/GamesInvite";
import { Movements } from "./_ui/Movements";
import { NextChallenge } from "./_ui/NextChallenge";
import { PointsSummary } from "./_ui/PointsSummary";
import { Rankings } from "./_ui/Rankings";
import { Rewards } from "./_ui/Rewards";
import { CommitteePodium, type CommitteePodiumEntry } from "./CommitteePodium";
import { markSeenAction } from "./coleccion/actions";
import { committeeEntries } from "./committee-entries";
import { pointLevelLabel } from "./point-labels";
import { BOARDS } from "./point-routes";
import { unseenCards } from "./unseen-cards";

// GH Points en Mi OE (06-mapa-del-sitio.md, ADR-035): saldo, nivel, movimientos y los tableros del
// semestre (top 10 con nombres más el puesto propio).

export const metadata: Metadata = { title: t("T-080") };

async function loadCommitteeEntries(termId: string): Promise<CommitteePodiumEntry[]> {
  const ranked = await rankCommittees(termId);
  const committees = await listCommitteesByIds(ranked.map((item) => item.row.committeeId));
  return committeeEntries(ranked, new Map(committees.map((item) => [item.id, item.name])));
}

/** Los diez primeros con puntos. */
async function topPeople(boards: ReturnType<typeof peopleBoards>, board: "nuevos" | "veteranos") {
  const ranked = await boards.rank(board === "nuevos" ? "NEW" : "VETERAN");
  return ranked.filter((item) => item.total > 0).slice(0, 10);
}

export default async function GhPointsPage({ searchParams }: PageProps<"/app/gh-points">) {
  const actor = await requireActor("/app/gh-points");
  const search = await searchParams;
  const tablero = BOARDS.find((key) => key === single(search.tablero)) ?? "nuevos";
  const [terms, current, membership, configuredCutoffs, gamification] = await Promise.all([
    listAllTerms(),
    getCurrentTerm(),
    getMembershipRef(actor.personId),
    requireConfig("points.levels"),
    loadGamificationSettings(),
  ]);
  const term = terms.find((item) => item.id === single(search.semestre)) ?? current;
  if (!term) {
    return (
      <NoTerm title={t("T-080")}>
        <Link href="/app/juegos" className="boton-secundario">
          {t("T-2625")}
        </Link>
      </NoTerm>
    );
  }

  // El puesto propio y el top 10 salen de los mismos tableros: se arman una vez por vista.
  const boards = peopleBoards(term.id);
  const [total, entries, position, assemblies, presenceStreak, rewards] = await Promise.all([
    balanceFor(actor.personId, term.id),
    listEntriesFor(actor.personId, term.id),
    membership ? boards.position(actor.personId, membership.firstTermId) : null,
    assemblyStatusFor(actor.personId, term),
    getPresenceStreak(actor.personId, term.id),
    listRewardsFor(actor.personId, term.id),
  ]);
  const cutoffs = levelCutoffsForTerm(term, configuredCutoffs);
  const level = levelFor(total, cutoffs);
  // «Tu próximo reto» es de quien tiene membresía, con la gamificación encendida.
  const showNextChallenge = gamification.enabled && membership !== null;
  const nextChallenge = showNextChallenge
    ? await nextChallengeForMember(actor.personId, term.id)
    : null;
  const unseen = gamification.enabled ? await unseenBadgesFor(actor.personId) : [];
  const committees = tablero === "comites" ? await loadCommitteeEntries(term.id) : [];
  const people = tablero === "comites" ? [] : await topPeople(boards, tablero);

  return (
    <div className="flex flex-col gap-10">
      <BadgeUnlock unseen={unseenCards(unseen)} onSeen={markSeenAction} />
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
            <input type="hidden" name="tablero" value={tablero} />
          </TermForm>
        ) : null}
      </header>

      <PointsSummary term={term} total={total} level={level}>
        <p className="mt-6 text-sm" data-puesto={position?.rank ?? ""}>
          {position?.rank
            ? `${t("T-559")}: ${t("T-540", { puesto: position.rank, total: position.of })}`
            : t("T-541")}
        </p>
      </PointsSummary>
      <PresenceStreak streak={presenceStreak} />

      {rewards.length > 0 ? (
        <Rewards
          rewards={rewards}
          total={total}
          claimed={single(search.recompensa) === "1"}
          error={single(search.recompensa_error)}
        />
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">{t("T-3435")}</summary>
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
          {cutoffs.map((cutoff, index) => (
            <div key={cutoff}>
              <dt className="font-semibold">{pointLevelLabel(index)}</dt>
              <dd className="text-tinta-suave">{t("T-3436", { n: cutoff })}</dd>
            </div>
          ))}
        </dl>
      </details>

      {showNextChallenge ? <NextChallenge card={nextChallenge} /> : null}

      {/* Los juegos viven en su propia sección (ADR-075); aquí queda el camino de vuelta. */}
      <GamesInvite />
      <Movements entries={entries} />
      <Section id="asambleas" title={t("T-544")} gap={4} display>
        <p className="font-semibold">
          {t("T-545", {
            n: attendedRequired(assemblies.requirement, assemblies.compliance),
            total: requiredTotal(assemblies.requirement),
          })}
        </p>
        <AssemblyList assemblies={assemblies.assemblies} />
      </Section>
      <Rankings termId={term.id} board={tablero}>
        {committees.length > 0 ? (
          <CommitteePodium key={term.id} entries={committees} />
        ) : people.length === 0 ? (
          <Vacio texto={t("T-542")} elemento="bucle" color="text-oe-blue" />
        ) : (
          <ol className="flex list-none flex-col gap-2 p-0">
            {people.map(({ rank, total: points, row }) => {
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
                  <span className="font-semibold tabular-nums">{String(points)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </Rankings>
    </div>
  );
}
