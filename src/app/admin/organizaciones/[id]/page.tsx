import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type SearchParams, single } from "@/app/_lib/search";
import {
  getOrganization,
  listCardsByOrganization,
  listContacts,
  listOrganizationInteractions,
  listOrganizationTagIds,
  listTasks,
  ORGANIZATION_KINDS,
} from "@/modules/crm";
import { assigneeOptions } from "@/modules/crm/admin";
import { requireAdminActor } from "@/modules/identity";
import { listAllTags, searchPeople } from "@/modules/people";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminActionsMenu } from "@/shared/admin-kit/AdminActionsMenu";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { LinkContact, NewContactForm, NoteForm, TagsForm, TaskForm } from "./_ui/PanelForms";
import { CardsSection, ContactsSection, TasksSection, TimelineSection } from "./_ui/Sections";

// Detalle de una organización (ADR-037): contactos externos, línea de tiempo con notas, tareas y
// tarjetas de patrocinio. Paneles por URL (?accion=contacto|vincular|nota|tarea|etiquetas).

type Organization = NonNullable<Awaited<ReturnType<typeof getOrganization>>>;

const ID = /^[a-z0-9-]{10,40}$/;

export async function generateMetadata({
  params,
}: PageProps<"/admin/organizaciones/[id]">): Promise<Metadata> {
  const { id } = await params;
  const organization = ID.test(id) ? await getOrganization(id) : null;
  return { title: organization?.name ?? tList("T-947")[1] };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/organizaciones/[id]">) {
  const { id } = await params;
  const base = `/admin/organizaciones/${id}`;
  await requireAdminActor(base);
  const organization = ID.test(id) ? await getOrganization(id) : null;
  if (!organization) {
    notFound();
  }
  const search: SearchParams = await searchParams;
  const accion = single(search.accion);
  const error = single(search.error);
  const q = single(search.q).trim();
  const [contacts, interactions, tasks, tagIds, tags, assignees, candidates, cards] =
    await Promise.all([
      listContacts(id),
      listOrganizationInteractions(id),
      listTasks({ q: "", organizationId: id, page: 1, pageSize: 50 }),
      listOrganizationTagIds(id),
      listAllTags(),
      accion === "tarea" ? assigneeOptions() : [],
      accion === "vincular" && q ? searchPeople(q) : [],
      listCardsByOrganization(id),
    ]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <OrganizationHeading organization={organization} />
        <DoneNotice look="box">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
        <ErrorNotice look="box">{error && !accion ? error : null}</ErrorNotice>
        {organization.notes.trim() ? <Markdown source={organization.notes} /> : null}
      </header>

      <div className="grid gap-8 lg:grid-cols-2">
        <ContactsSection organizationId={id} contacts={contacts} />
        <TimelineSection organizationId={id} interactions={interactions} />
        <TasksSection organizationId={id} tasks={tasks.rows} />
        <CardsSection cards={cards} />
      </div>

      {accion ? (
        <ResourcePanel title={panelTitle(accion)} closeHref={base} closeLabel={t("T-291")}>
          <ErrorNotice look="box">{error}</ErrorNotice>
          {accion === "contacto" ? <NewContactForm organizationId={id} /> : null}
          {accion === "vincular" ? (
            <LinkContact organizationId={id} q={q} candidates={candidates} />
          ) : null}
          {accion === "nota" ? <NoteForm organizationId={id} /> : null}
          {accion === "tarea" ? <TaskForm organizationId={id} assignees={assignees} /> : null}
          {accion === "etiquetas" ? (
            <TagsForm organizationId={id} tags={tags} selected={tagIds} />
          ) : null}
        </ResourcePanel>
      ) : null}
    </div>
  );
}

function panelTitle(accion: string): string {
  switch (accion) {
    case "contacto":
      return tList("T-954")[0];
    case "vincular":
      return tList("T-954")[1];
    case "nota":
      return tList("T-456")[0];
    case "tarea":
      return t("T-251");
    case "etiquetas":
      return tList("T-951")[4];
    default:
      return "";
  }
}

function OrganizationHeading({ organization }: { organization: Organization }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg">{organization.name}</h1>
        <Insignia fondo="sky">
          {tLabels("T-949", ORGANIZATION_KINDS)[organization.kind] ?? organization.kind}
        </Insignia>
        {organization.tagNames.map((tag) => (
          <Insignia key={tag} fondo="paper">
            {tag}
          </Insignia>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {organization.website ? (
          <a
            href={organization.website}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            {organization.website}
          </a>
        ) : null}
        <Link href={`/admin/organizaciones?editar=${organization.id}`} className="underline">
          {t("T-252")}
        </Link>
        <AdminActionsMenu label={t("T-1500")}>
          <Link
            href={`/admin/organizaciones/${organization.id}?accion=etiquetas`}
            className="block rounded-lg px-3 py-2 hover:bg-fondo-suave"
          >
            {tList("T-951")[4]}
          </Link>
        </AdminActionsMenu>
        <Link href="/admin/organizaciones" className="underline">
          {tList("T-947")[1]}
        </Link>
      </div>
    </>
  );
}
