import type { ReactNode } from "react";
import { requireCompetitionOperator } from "@/app/_authz/competition";
import { single } from "@/app/_lib/search";
import {
  COMPETITION_STATUSES,
  type CompetitionRow,
  creditBalances,
  getLiveRotations,
  getRecordingTracker,
  getRotation,
  getScheduleForValidation,
  listAnnouncements,
  listBases,
  listCaptains,
  listExtras,
  listLedger,
  listMarkets,
  listPendingMatchups,
  listPowerBoard,
  listRegistrationCandidates,
  listRotations,
  listStaff,
  listStandings,
  listSupport,
  listTeams,
  THE_GAMES_ROLE_CODE,
  validateSchedule,
} from "@/modules/competition";
import { Actualizador } from "@/modules/competition/components/Actualizador";
import { listFormOptions } from "@/modules/forms";
import { type Actor, listPeopleWithPassword } from "@/modules/identity";
import { isMacroeventDirector, listActiveMemberRefs } from "@/modules/people";
import { SectionNav } from "@/shared/admin-kit/SectionNav";
import { t, tLabels } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { Anuncios, Apuestas } from "./_ui/Community";
import { Extras } from "./_ui/Extras";
import { Poderes } from "./_ui/Powers";
import { Resultados } from "./_ui/Results";
import { Rotaciones } from "./_ui/Rotations";
import { Bases, Resumen } from "./_ui/Setup";
import { Personal } from "./_ui/Staff";
import { OperationsRoom, Posiciones } from "./_ui/Standings";
import type { PanelContext } from "./_ui/shared";
import { Equipos } from "./_ui/Teams";
import { Seguimiento } from "./_ui/Tracking";

// Panel del operador de The Games (ADR-089, ADR-091): una pestaña por área, como la ficha de un
// macroevento. Solo se leen los datos de la pestaña abierta. Seguimiento va de última (ADR-105).

const AREAS = [
  "resumen",
  "equipos",
  "bases",
  "personal",
  "rotaciones",
  "resultados",
  "posiciones",
  "extras",
  "anuncios",
  "apuestas",
  "poderes",
  "seguimiento",
] as const;
type Area = (typeof AREAS)[number];

export async function generateMetadata() {
  return { title: t("T-2763") };
}

interface PanelInput {
  id: string;
  actor: Actor;
  competition: CompetitionRow;
  context: PanelContext;
  search: Awaited<PageProps<"/admin/the-games/[id]">["searchParams"]>;
  serverNow: string;
}

/** Cada pestaña lee sus datos y arma su panel. */
const PANELS: Record<Area, (input: PanelInput) => Promise<ReactNode>> = {
  resumen: async ({ id, actor, competition, context }) => {
    const [teams, bases, rotations, forms] = await Promise.all([
      listTeams(id),
      listBases(id),
      listRotations(id),
      listFormOptions(),
    ]);
    return (
      <Resumen
        context={context}
        competition={competition}
        counts={{ teams: teams.length, bases: bases.length, rotations: rotations.length }}
        forms={forms}
        isAdmin={actor.isAdmin}
      />
    );
  },
  equipos: async ({ id, actor, competition, context }) => {
    const [teams, candidates, captains] = await Promise.all([
      listTeams(id),
      listRegistrationCandidates(id),
      listCaptains(id),
    ]);
    return (
      <Equipos
        context={context}
        teams={teams}
        candidates={candidates}
        hasForm={competition.registrationFormId !== null}
        captains={captains}
        showCaptains={competition.showCaptains}
        isAdmin={actor.isAdmin}
      />
    );
  },
  bases: async ({ id, context }) => <Bases context={context} bases={await listBases(id)} />,
  personal: async ({ id, actor, competition, context }) => {
    const [staff, support, bases, members, director] = await Promise.all([
      listStaff(id),
      listSupport(id),
      listBases(id),
      listActiveMemberRefs(true),
      actor.isAdmin
        ? Promise.resolve(false)
        : isMacroeventDirector(actor.personId, competition.editionId, THE_GAMES_ROLE_CODE),
    ]);
    // Quién de los líderes todavía no puede entrar: sin contraseña no registra (ADR-051, ADR-101).
    const withPassword = await listPeopleWithPassword([
      ...new Set(staff.filter((row) => row.role === "JUDGE").map((row) => row.personId)),
    ]);
    return (
      <Personal
        context={context}
        tables={{ staff, support, bases, withPassword }}
        members={members
          .filter((member) => !member.anonymized)
          .sort((a, b) => a.fullName.localeCompare(b.fullName, "es"))}
        canImport={actor.isAdmin || director}
        isAdmin={actor.isAdmin}
      />
    );
  },
  rotaciones: async ({ id, context, search, serverNow }) => {
    const rotationId = single(search.rotacion);
    const [rotations, schedule, bases, teams, selected] = await Promise.all([
      listRotations(id),
      getScheduleForValidation(id),
      listBases(id),
      listTeams(id),
      rotationId ? getRotation(id, rotationId) : Promise.resolve(null),
    ]);
    return (
      <Rotaciones
        context={context}
        rotations={rotations}
        selected={selected}
        report={validateSchedule(schedule.rotations, schedule.teams, schedule.bases)}
        bases={bases}
        teams={teams}
        serverNow={serverNow}
      />
    );
  },
  resultados: async ({ id, context, serverNow }) => {
    const [{ current }, pending] = await Promise.all([
      getLiveRotations(id),
      listPendingMatchups(id),
    ]);
    return (
      <>
        <Actualizador intervalMs={15_000} />
        <Resultados context={context} current={current} pending={pending} serverNow={serverNow} />
      </>
    );
  },
  posiciones: async ({ id, competition, context, search }) => {
    const standings = await listStandings(id);
    return (
      <>
        <OperationsRoom competition={competition} standings={standings} />
        <Posiciones
          context={context}
          standings={standings}
          scope={single(search.alcance)}
          showStandings={competition.showStandings}
        />
      </>
    );
  },
  extras: async ({ id, context }) => {
    const [extras, teams, ledger] = await Promise.all([
      listExtras(id),
      listTeams(id),
      listLedger(id),
    ]);
    return <Extras context={context} extras={extras} teams={teams} ledger={ledger} />;
  },
  anuncios: async ({ id, context }) => (
    <Anuncios context={context} announcements={await listAnnouncements(id)} />
  ),
  apuestas: async ({ id, competition, context }) => {
    const [markets, teams, balances] = await Promise.all([
      listMarkets(id),
      listTeams(id),
      creditBalances(id),
    ]);
    return (
      <Apuestas
        context={context}
        competition={competition}
        markets={markets}
        teams={teams}
        balances={balances}
      />
    );
  },
  poderes: async ({ id, context }) => (
    <Poderes context={context} board={await listPowerBoard(id)} />
  ),
  seguimiento: async ({ id, search }) => {
    const jornada = single(search.jornada);
    const day = jornada === "1" ? 1 : jornada === "2" ? 2 : null;
    return (
      <>
        <Actualizador intervalMs={15_000} />
        <Seguimiento tracker={await getRecordingTracker(id, day)} />
      </>
    );
  },
};

export default async function CompetitionPage({
  params,
  searchParams,
}: PageProps<"/admin/the-games/[id]">) {
  const { id } = await params;
  const search = await searchParams;
  const requested = single(search.area);
  const area = AREAS.find((value) => value === requested) ?? "resumen";
  const base = `/admin/the-games/${id}`;
  const { actor, competition } = await requireCompetitionOperator(id, `${base}?area=${area}`);
  const context = { competitionId: id, area };
  const labels = tLabels("T-2805", AREAS);
  const options = AREAS.map((value) => ({
    value,
    label: labels[value] ?? value,
    href: `${base}?area=${value}`,
  }));
  const serverNow = new Date().toISOString();
  const statusLabel = tLabels("T-2804", COMPETITION_STATUSES)[competition.status];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link href="/admin/the-games" className="self-start text-sm underline">
          {t("T-2763")}
        </Link>
        <h1 className="text-display-lg">{competition.name}</h1>
        <p className="text-tinta-suave">
          {statusLabel}
          {competition.isRehearsal ? ` · ${t("T-2892")}` : ""}
        </p>
      </header>
      {single(search.guardado) === "1" ? (
        <output className="rounded-xl border border-borde px-4 py-3">{t("T-259")}</output>
      ) : null}
      {single(search.aviso) ? (
        <output className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
          {single(search.aviso)}
        </output>
      ) : null}
      <ErrorNotice look="small">{single(search.error)}</ErrorNotice>
      <SectionNav label={t("T-2763")} active={area} options={options} />
      {await PANELS[area]({ id, actor, competition, context, search, serverNow })}
    </div>
  );
}
