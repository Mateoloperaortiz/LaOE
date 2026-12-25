import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { getPublicMediaRef, MediaImage, type MediaRef } from "@/modules/content";
import { listInstitutionalDirectory } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { tList } from "@/shared/copy";
import { initials } from "../_ui/initials";
import { PageHeader } from "../_ui/PageHeader";
import { Section } from "../_ui/Section";

// El directorio institucional (ADR-197): las personas de la Universidad con las que trabaja la OE,
// para saber a quién le corresponde cada asunto. Lo ve toda la OE; solo trae datos de trabajo, y la
// foto solo de quien autorizó publicarla.

const [pageTitle] = tList("T-5141");
export const metadata: Metadata = { title: pageTitle };

type Contact = Awaited<ReturnType<typeof listInstitutionalDirectory>>[number]["people"][number];

function ContactCard({ contact, photo }: { contact: Contact; photo: MediaRef | null | undefined }) {
  const [, , , , , functionsLabel, handlesLabel] = tList("T-5141");
  return (
    <li className="flex gap-3 rounded-tarjeta bg-superficie p-4">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-oe-sky">
        {photo ? (
          <MediaImage
            asset={photo}
            alt={contact.fullName}
            sizes="56px"
            className="h-full w-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center font-semibold text-oe-navy"
          >
            {initials(contact.fullName)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <p className="m-0 font-semibold">{contact.fullName}</p>
        <p className="m-0 text-tinta-secundaria">{contact.role}</p>
        {contact.functions ? (
          <p className="m-0">
            <span className="font-semibold">{functionsLabel}: </span>
            {contact.functions}
          </p>
        ) : null}
        {contact.handles ? (
          <p className="m-0">
            <span className="font-semibold">{handlesLabel}: </span>
            {contact.handles}
          </p>
        ) : null}
      </div>
    </li>
  );
}

export default async function InstitutionalDirectoryPage({
  searchParams,
}: PageProps<"/app/directorio-institucional">) {
  await requireActor("/app/directorio-institucional");
  const query = await searchParams;
  const q = single(query.q).trim().toLowerCase();
  const units = await listInstitutionalDirectory({ publishedOnly: true });
  const matches = (text: string) => q.length === 0 || text.toLowerCase().includes(q);
  const shown = units
    .map((unit) => ({
      ...unit,
      people: unit.people.filter((item) =>
        matches(`${unit.name} ${item.fullName} ${item.role} ${item.functions} ${item.handles}`),
      ),
    }))
    .filter((unit) => unit.people.length > 0);
  const photos = new Map(
    await Promise.all(
      shown
        .flatMap((unit) => unit.people)
        .flatMap((item) => (item.photoAssetId ? [item.photoAssetId] : []))
        .map(async (id) => [id, await getPublicMediaRef(id)] as const),
    ),
  );
  const [heading, intro, searchLabel, searchButton, emptyText] = tList("T-5141");

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={heading} intro={intro} />
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="etiqueta-corta">{searchLabel}</span>
          <input
            name="q"
            type="search"
            defaultValue={single(query.q)}
            className="min-h-11 rounded-xl border border-borde bg-fondo px-3"
          />
        </label>
        <button type="submit" className="boton-secundario min-h-11 px-4">
          {searchButton}
        </button>
      </form>
      {shown.length === 0 ? <p className="text-tinta-secundaria">{emptyText}</p> : null}
      {shown.map((unit) => (
        <Section key={unit.id} id={`unidad-${unit.id}`} title={unit.name} gap={3}>
          <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
            {unit.people.map((item) => (
              <ContactCard
                key={item.contactId}
                contact={item}
                photo={item.photoAssetId ? photos.get(item.photoAssetId) : null}
              />
            ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
