import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import {
  assemblyStatusFor,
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
  unseenBadgesFor,
} from "@/modules/participation";
import { BadgeUnlock } from "@/modules/participation/components/BadgeUnlock";
import { PresenceStreak } from "@/modules/participation/components/PresenceStreak";
import { getMembershipRef, listCommitteesByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Vacio } from "../_ui/Vacio";
import { Movements } from "./_ui/Movements";
import { NextChallenge } from "./_ui/NextChallenge";
import { PointsSummary } from "./_ui/PointsSummary";
import { PeopleRanking, type PersonStanding, Rankings } from "./_ui/Rankings";
import { Rewards } from "./_ui/Rewards";
import { TermAssemblies } from "./_ui/TermAssemblies";
import { CommitteePodium, type CommitteePodiumEntry } from "./CommitteePodium";
import { markSeenAction } from "./coleccion/actions";
import { committeeEntries } from "./committee-entries";
import { pointLevelLabel } from "./point-labels";
import { BOARDS } from "./point-routes";

// GH Points en Mi OE (06-mapa-del-sitio.md, ADR-035): saldo, nivel, movimientos y los tableros del
// semestre (top 10 con nombres más el puesto propio).

export const metadata: Metadata = { title: t("T-080") };

/** Los diez primeros con puntos, sin el nombre de quien ya no se muestra. */
function topPeople(
  ranked: Awaited<ReturnType<ReturnType<typeof peopleBoards>["rank"]>>,
  personId: string,
): PersonStanding[] {
  return ranked
    .filter((item) => item.total > 0)
    .slice(0, 10)
    .map((item) => ({
      rank: item.rank,
      name: item.row.anonymized ? t("T-223") : item.row.name,
      total: String(item.total),
      mine: item.row.personId === personId,
    }));
}

async function loadCommitteeEntries(termId: string): Promise<CommitteePodiumEntry[]> {
  const ranked = await rankCommittees(termId);
  const committees = await listCommitteesByIds(ranked.map((item) => item.row.committeeId));
  return committeeEntries(ranked, new Map(committees.map((item) => [item.id, item.name])));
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
      <div className="flex flex-col gap-6">
        <h1 className="text-display-lg">{t("T-080")}</h1>
        <Vacio texto={t("T-548")} />
        <Link href="/app/juegos" className="boton-secundario">
          {t("T-2625")}
        </Link>
      </div>
    );
  }

  // El puesto propio y el top 10 salen de los mismos tableros: se arman una vez por vista.
  const boards = peopleBoards(term.id);
  const [total, entries, position, assemblies, presenceStreak, rewards] = await Promise.all([
    balanceFor(actor.personId, term.id),
    listEntriesFor(actor.personId, term.id),
    membership ? boards.position(actor.personId, membership.firstTermId) : Promise.resolve(null),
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
  const people =
    tablero === "comites"
      ? []
      : topPeople(await boards.rank(tablero === "nuevos" ? "NEW" : "VETERAN"), actor.personId);

  return (
    <div className="flex flex-col gap-10">
      <BadgeUnlock
        unseen={unseen.map((item) => ({
          achievementId: item.achievement.id,
          name: item.badge.name,
          family: item.badge.family,
          level: item.badge.level,
          boosterKind: item.boosterKind,
        }))}
        onSeen={markSeenAction}
      />
      <header className="flex flex-col gap-3">
        <h1 className="text-display-lg">{t("T-080")}</h1>
        {terms.length > 1 ? (
          <ActionForm
            key={term.id}
            action="/app/gh-points"
            method="get"
            className="flex items-center gap-2 text-sm"
          >
            <input type="hidden" name="tablero" value={tablero} />
            <label htmlFor="semestre" className="eyebrow text-xs">
              {t("T-550")}
            </label>
            <select
              id="semestre"
              name="semestre"
              defaultValue={term.id}
              className="rounded-xl border-2 border-borde bg-fondo px-3 py-1"
            >
              {terms.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code}
                </option>
              ))}
            </select>
            <button type="submit" className="boton-secundario min-h-8 px-3 py-1 text-sm">
              {t("T-250")}
            </button>
          </ActionForm>
        ) : null}
      </header>

      <PointsSummary term={term} total={total} level={level} position={position} />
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
      <section aria-labelledby="juegos" className="flex flex-col items-start gap-3">
        <h2 id="juegos" className="text-display-md">
          {t("T-2621")}
        </h2>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-3429")}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/app/juegos" className="boton-secundario">
            {t("T-2625")}
          </Link>
          <Link href="/app/juegos/wordle" className="boton-secundario">
            {t("T-1257")}
          </Link>
        </div>
      </section>

      <Movements entries={entries} />
      <TermAssemblies {...assemblies} />
      <Rankings termId={term.id} board={tablero}>
        {committees.length > 0 ? (
          <CommitteePodium key={term.id} entries={committees} />
        ) : (
          <PeopleRanking people={people} />
        )}
      </Rankings>
    </div>
  );
}
