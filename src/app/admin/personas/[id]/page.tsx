import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireStepUp } from "@/app/_lib/actor";
import { type SearchParams, single } from "@/app/_lib/search";
import { countOpenTasksFor, latestContact, listInteractions } from "@/modules/crm";
import {
  type Actor,
  type ActorPermission,
  listPermissionsFor,
  requireAdminActor,
} from "@/modules/identity";
import {
  assemblyStatusFor,
  attendedRequired,
  balanceFor,
  requiredTotal,
} from "@/modules/participation";
import {
  type CurrentCommittees,
  getCurrentCommittees,
  getPerson360,
  listAllCommittees,
  listPersonTags,
  type Person360,
} from "@/modules/people";
import { listTeamParticipations } from "@/modules/permanence";
import { TeamParticipations } from "@/modules/permanence/components/TeamParticipations";
import { getPrivacyPolicyState } from "@/modules/system";
import { listAllTerms, type TermRow } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { ActivePanel } from "./_ui/ActivePanel";
import { CommunicationsTab } from "./_ui/CommunicationsTab";
import { FormsTab } from "./_ui/FormsTab";
import { MembershipTab } from "./_ui/MembershipTab";
import { ParticipationTab } from "./_ui/ParticipationTab";
import { PermanenceTab } from "./_ui/PermanenceTab";
import { PersonalDataTab } from "./_ui/PersonalDataTab";
import { PersonHeader } from "./_ui/PersonHeader";
import { PersonTabs } from "./_ui/PersonTabs";
import { fullName, personHref } from "./_ui/person";
import { MAIN_KINDS, TABS, type Tab, TIMELINE_FILTERS, tabLabels } from "./_ui/person-tabs";
import { RequestsTab } from "./_ui/RequestsTab";
import { TasksTab } from "./_ui/TasksTab";
import { RecentActivity, SummaryTab, TimelineTab } from "./_ui/TimelineTab";

// Persona 360 (02-crm.md, ADR-034): UI a medida con pestañas por URL y acciones en panel lateral.

/** Cuántas entradas de la línea muestra la ficha como actividad reciente. */
const RECENT_ACTIVITY = 8;

export async function generateMetadata({
  params,
}: PageProps<"/admin/personas/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await getPerson360(id);
  return { title: data ? fullName(data.person) : "" };
}

export default async function PersonPage({
  params,
  searchParams,
}: PageProps<"/admin/personas/[id]">) {
  const { id } = await params;
  const search = await searchParams;
  const actor = await requireAdminActor(`/admin/personas/${id}`);
  const data = await getPerson360(id);
  if (!data) {
    notFound();
  }
  const requested = single(search.pestana);
  const tab = TABS.find((key) => key === requested) ?? "resumen";
  const action = single(search.accion);
  if (action === "anonimizar") {
    requireStepUp(actor, personHref(id, tab, { accion: action }));
  }
  const [currentCommittees, permissions, committees, terms, tags, policy] = await Promise.all([
    getCurrentCommittees(id),
    listPermissionsFor(id),
    listAllCommittees(),
    listAllTerms(),
    listPersonTags(id),
    getPrivacyPolicyState(),
  ]);
  const error = single(search.error);
  const committeeNames = new Map(committees.map((item) => [item.id, item.name]));
  const content = await tabContent(tab, {
    search,
    actor,
    data,
    currentCommittees,
    permissions,
    committeeNames,
    terms,
    policyReady: policy.ready,
  });

  return (
    <div className="flex flex-col gap-8">
      <PersonHeader
        data={data}
        currentCommittees={currentCommittees}
        permissions={permissions}
        committeeNames={committeeNames}
        tags={tags}
      />
      <DoneNotice look="box">{doneText(single(search.guardado))}</DoneNotice>
      <ErrorNotice look="box">{action ? null : error}</ErrorNotice>
      <PersonTabs personId={id} active={tab} />
      <section aria-label={tabLabels()[tab]}>{content}</section>
      {action ? (
        <ActivePanel
          action={action}
          frame={{ personId: id, closeHref: personHref(id, tab), error }}
          data={data}
          currentCommittees={currentCommittees}
          terms={terms}
          term={requestedTerm(terms, search)}
          tags={tags}
          noteId={single(search.nota)}
          policyReady={policy.ready}
        />
      ) : null}
    </div>
  );
}

function doneText(saved: string): string | null {
  if (saved === "carnet") return t("T-1213");
  return saved === "1" ? t("T-259") : null;
}

/** El término de `?semestre=`, si existe. */
function requestedTerm(terms: TermRow[], search: SearchParams): TermRow | undefined {
  return terms.find((item) => item.id === single(search.semestre));
}

type PersonView = {
  search: SearchParams;
  actor: Actor;
  data: Person360;
  currentCommittees: CurrentCommittees;
  permissions: ActorPermission[];
  committeeNames: Map<string, string>;
  terms: TermRow[];
  policyReady: boolean;
};

async function tabContent(tab: Tab, view: PersonView): Promise<ReactNode> {
  const { search, actor, data, currentCommittees, terms } = view;
  const personId = data.person.id;
  switch (tab) {
    case "resumen":
      return summary(view);
    case "participacion":
      return (
        <ParticipationTab
          personId={personId}
          termCodes={new Map(terms.map((item) => [item.id, item.code]))}
        />
      );
    case "permanencia":
      return (
        <PermanenceTab
          personId={personId}
          termId={(requestedTerm(terms, search) ?? currentCommittees.term)?.id ?? null}
          terms={terms}
          action={single(search.accion)}
          error={single(search.error)}
        />
      );
    case "formularios":
      return <FormsTab personId={personId} />;
    case "solicitudes":
      return <RequestsTab personId={personId} />;
    case "linea": {
      const requested = single(search.tipo);
      const filter = TIMELINE_FILTERS.find((key) => key === requested) ?? "ALL";
      return (
        <TimelineTab
          personId={personId}
          interactions={
            await listInteractions(personId, filter === "OTHER" ? { except: MAIN_KINDS } : filter)
          }
          filter={filter}
          actorId={actor.personId}
        />
      );
    }
    case "membresia":
      return <MembershipTab data={data} currentCommittees={currentCommittees} />;
    case "comunicaciones":
      return <CommunicationsTab data={data} viewerId={actor.personId} />;
    case "tareas":
      return <TasksTab personId={personId} />;
    case "datos":
      return <PersonalDataTab data={data} policyReady={view.policyReady} />;
  }
}

/** La ficha abre con la actividad reciente y, al lado, las propiedades (ADR-169). */
async function summary({
  actor,
  data,
  currentCommittees: { term },
  permissions,
  committeeNames,
}: PersonView) {
  const personId = data.person.id;
  const [interactions, openTasks, lastContact, balance, assemblies, teams] = await Promise.all([
    listInteractions(personId, "ALL"),
    countOpenTasksFor(personId),
    latestContact(personId),
    term && balanceFor(personId, term.id),
    term && assemblyStatusFor(personId, term),
    term && listTeamParticipations([personId], term.id),
  ]);
  const [activityTitle, propertiesTitle] = tList("T-4917");
  return (
    <div className="persona-ficha">
      <div className="flex min-w-0 flex-col gap-6">
        {term ? <TeamParticipations items={teams?.get(personId) ?? []} term={term.code} /> : null}
        <section aria-labelledby="ficha-actividad" className="flex flex-col gap-3">
          <h2 id="ficha-actividad" className="text-titulo-md">
            {activityTitle}
          </h2>
          <RecentActivity
            personId={personId}
            interactions={interactions.slice(0, RECENT_ACTIVITY)}
            actorId={actor.personId}
          />
        </section>
      </div>
      <aside aria-label={propertiesTitle} className="persona-ficha-propiedades">
        <SummaryTab
          data={data}
          permissions={permissions}
          committeeNames={committeeNames}
          lastContact={lastContact}
          openTasks={openTasks}
          balance={balance}
          assemblies={
            assemblies &&
            t("T-670", {
              n: attendedRequired(assemblies.requirement, assemblies.compliance),
              total: requiredTotal(assemblies.requirement),
            })
          }
        />
      </aside>
    </div>
  );
}
