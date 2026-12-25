import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { type SearchParams, single } from "@/app/_lib/search";
import {
  countOpenTasksFor,
  type InteractionKind,
  latestContact,
  listInteractions,
} from "@/modules/crm";
import {
  type Actor,
  type ActorPermission,
  hasRecentStepUp,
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
  getMyMembership,
  getPerson360,
  listAllCommittees,
  listPersonTags,
  type MyMembershipView,
  type Person360,
} from "@/modules/people";
import { listTeamParticipations } from "@/modules/permanence";
import { TeamParticipations } from "@/modules/permanence/components/TeamParticipations";
import { getPrivacyPolicyState } from "@/modules/system";
import { listAllTerms, type TermRow } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { Cabecera } from "./_ui/Cabecera";
import { isTab, isTimelineFilter, type Tab, tabLabels } from "./_ui/etiquetas";
import { Paneles } from "./_ui/Paneles";
import { Pestanas } from "./_ui/Pestanas";
import { fullName, personHref } from "./_ui/person";
import { TabComunicaciones } from "./_ui/TabComunicaciones";
import { TabDatos } from "./_ui/TabDatos";
import { TabFormularios } from "./_ui/TabFormularios";
import { TabMembresia } from "./_ui/TabMembresia";
import { TabParticipacion } from "./_ui/TabParticipacion";
import { TabPermanencia } from "./_ui/TabPermanencia";
import { TabSolicitudes } from "./_ui/TabSolicitudes";
import { RecentActivity, TabLinea, TabResumen } from "./_ui/Tabs";
import { TabTareas } from "./_ui/TabTareas";

// Persona 360 (02-crm.md, ADR-034): UI a medida con pestañas por URL y acciones en panel lateral.

/** Cuántas entradas de la línea muestra la ficha como actividad reciente. */
const RECENT_ACTIVITY = 8;

/** Los tipos con filtro propio en la línea de tiempo; «Otros» es todo lo demás. */
const MAIN_KINDS: InteractionKind[] = [
  "NOTE",
  "MEMBERSHIP",
  "COMMITTEES",
  "CONSENT",
  "DATA",
  "IMPORTED",
  "PARTICIPATION",
  "FORM",
  "PIPELINE",
  "REQUEST",
  "CALL",
];

export async function generateMetadata({
  params,
}: PageProps<"/admin/personas/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await getPerson360(id);
  return { title: data ? fullName(data.person) : "" };
}

export default async function PersonaPage({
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
  const tab: Tab = isTab(requested) ? requested : "resumen";
  const accion = single(search.accion);
  if (accion === "anonimizar" && !hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(personHref(id, tab, { accion }))}`);
  }
  const [my, permissions, committees, terms, tags, policy] = await Promise.all([
    getMyMembership(id),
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
    my,
    permissions,
    committeeNames,
    terms,
    policyReady: policy.ready,
  });

  return (
    <div className="flex flex-col gap-8">
      <Cabecera
        data={data}
        my={my}
        permissions={permissions}
        committeeNames={committeeNames}
        tags={tags}
      />
      <DoneNotice look="box">{doneText(single(search.guardado))}</DoneNotice>
      <ErrorNotice look="box">{accion ? null : error}</ErrorNotice>
      <Pestanas personId={id} active={tab} />
      <section aria-label={tabLabels()[tab]}>{content}</section>
      {accion ? (
        <Paneles
          accion={accion}
          frame={{ personId: id, closeHref: personHref(id, tab), error }}
          data={data}
          my={my}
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

function doneText(guardado: string): string | null {
  if (guardado === "carnet") return t("T-1213");
  return guardado === "1" ? t("T-259") : null;
}

/** El término de `?semestre=`, si existe. */
function requestedTerm(terms: TermRow[], search: SearchParams): TermRow | undefined {
  return terms.find((item) => item.id === single(search.semestre));
}

type PersonView = {
  search: SearchParams;
  actor: Actor;
  data: Person360;
  my: MyMembershipView;
  permissions: ActorPermission[];
  committeeNames: Map<string, string>;
  terms: TermRow[];
  policyReady: boolean;
};

async function tabContent(tab: Tab, view: PersonView): Promise<ReactNode> {
  const { search, actor, data, my, terms } = view;
  const personId = data.person.id;
  switch (tab) {
    case "resumen":
      return summary(view);
    case "participacion":
      return (
        <TabParticipacion
          personId={personId}
          termCodes={new Map(terms.map((item) => [item.id, item.code]))}
        />
      );
    case "permanencia":
      return (
        <TabPermanencia
          personId={personId}
          termId={(requestedTerm(terms, search) ?? my.term)?.id ?? null}
          terms={terms}
          accion={single(search.accion)}
          error={single(search.error)}
        />
      );
    case "formularios":
      return <TabFormularios personId={personId} />;
    case "solicitudes":
      return <TabSolicitudes personId={personId} />;
    case "linea": {
      const requested = single(search.tipo);
      const filter = isTimelineFilter(requested) ? requested : "ALL";
      return (
        <TabLinea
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
      return <TabMembresia data={data} my={my} />;
    case "comunicaciones":
      return <TabComunicaciones data={data} actor={actor} />;
    case "tareas":
      return <TabTareas personId={personId} />;
    case "datos":
      return <TabDatos data={data} policyReady={view.policyReady} />;
  }
}

/** La ficha abre con la actividad reciente y, al lado, las propiedades (ADR-169). */
async function summary({ actor, data, my: { term }, permissions, committeeNames }: PersonView) {
  const personId = data.person.id;
  const [interactions, openTasks, lastContact, balance, assemblies, teams] = await Promise.all([
    listInteractions(personId, "ALL"),
    countOpenTasksFor(personId),
    latestContact(personId),
    term && balanceFor(personId, term.id),
    term && assemblyStatusFor(personId, term),
    term && listTeamParticipations([personId], term.id),
  ]);
  const [actividad, propiedades] = tList("T-4917");
  return (
    <div className="persona-ficha">
      <div className="flex min-w-0 flex-col gap-6">
        {term ? <TeamParticipations items={teams?.get(personId) ?? []} term={term.code} /> : null}
        <section aria-labelledby="ficha-actividad" className="flex flex-col gap-3">
          <h2 id="ficha-actividad" className="text-titulo-md">
            {actividad}
          </h2>
          <RecentActivity
            personId={personId}
            interactions={interactions.slice(0, RECENT_ACTIVITY)}
            actorId={actor.personId}
          />
        </section>
      </div>
      <aside aria-label={propiedades} className="persona-ficha-propiedades">
        <TabResumen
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
