import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { RecordPanel } from "@/app/admin/_kit/RecordPanel";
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
import { AdminActionsMenu } from "@/shared/admin-kit/AdminActionsMenu";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { isRecordId } from "@/shared/lib/record-id";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { LinkContact, NewContactForm, NoteForm, TagsForm, TaskForm } from "./_ui/PanelForms";
import { CardsSection, ContactsSection, TasksSection, TimelineSection } from "./_ui/Sections";

// Detalle de una organización (ADR-037); el panel abierto va en la URL, en `?accion=`.

type Organization = NonNullable<Awaited<ReturnType<typeof getOrganization>>>;

export async function generateMetadata({
  params,
}: PageProps<"/admin/organizaciones/[id]">): Promise<Metadata> {
  const { id } = await params;
  const organization = isRecordId(id) ? await getOrganization(id) : null;
  return { title: organization?.name ?? tList("T-947")[1] };
}

export default async function Page({
  params,
  searchParams,
}: PageProps<"/admin/organizaciones/[id]">) {
  const { id } = await params;
  const base = `/admin/organizaciones/${id}`;
  await requireAdminActor(base);
  const organization = isRecordId(id) ? await getOrganization(id) : null;
  if (!organization) {
    notFound();
  }
  const search = await searchParams;
  const action = single(search.accion);
  const error = single(search.error);
  const q = single(search.q).trim();
  const [contacts, interactions, tasks, tagIds, tags, assignees, candidates, cards] =
    await Promise.all([
      listContacts(id),
      listOrganizationInteractions(id),
      listTasks({ q: "", organizationId: id, page: 1, pageSize: 50 }),
      listOrganizationTagIds(id),
      listAllTags(),
      action === "tarea" ? assigneeOptions() : [],
      action === "vincular" && q ? searchPeople(q) : [],
      listCardsByOrganization(id),
    ]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <OrganizationHeading organization={organization} />
        <DoneNotice look="box">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
        <ErrorNotice look="box">{error && !action ? error : null}</ErrorNotice>
        {organization.notes.trim() ? <Markdown source={organization.notes} /> : null}
      </header>

      <div className="grid gap-8 lg:grid-cols-2">
        <ContactsSection organizationId={id} contacts={contacts} />
        <TimelineSection organizationId={id} interactions={interactions} />
        <TasksSection organizationId={id} tasks={tasks.rows} />
        <CardsSection cards={cards} />
      </div>

      {action ? (
        <RecordPanel title={panelTitle(action)} closeHref={base} error={error}>
          {action === "contacto" ? <NewContactForm organizationId={id} /> : null}
          {action === "vincular" ? (
            <LinkContact organizationId={id} q={q} candidates={candidates} />
          ) : null}
          {action === "nota" ? <NoteForm organizationId={id} /> : null}
          {action === "tarea" ? <TaskForm organizationId={id} assignees={assignees} /> : null}
          {action === "etiquetas" ? (
            <TagsForm organizationId={id} tags={tags} selected={tagIds} />
          ) : null}
        </RecordPanel>
      ) : null}
    </div>
  );
}

function panelTitle(action: string): string {
  switch (action) {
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
        <Insignia background="sky">
          {tLabels("T-949", ORGANIZATION_KINDS)[organization.kind] ?? organization.kind}
        </Insignia>
        {organization.tagNames.map((tag) => (
          <Insignia key={tag} background="paper">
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
