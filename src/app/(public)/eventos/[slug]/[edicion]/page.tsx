import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getEnv } from "@/env";
import { excerpt, type MediaRef } from "@/modules/content";
import { getPublishedEdition, type PublicEdition } from "@/modules/events";
import { findOpenRegistrationForm, isRegistered } from "@/modules/forms";
import { getActor } from "@/modules/identity";
import { type CommitteeRef, listCommitteesByIds } from "@/modules/people";
import { CommitteeLogo } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { mediaUrl } from "@/shared/lib/media";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../../_ui/Afiche";
import { CoverPanel } from "../../../_ui/CoverPanel";
import { EditionStatus } from "../../../_ui/EditionCard";
import { EditionWhenWhere } from "../../../_ui/EditionWhenWhere";
import { coverOf, editionPath, isPastEdition } from "../../../_ui/event-covers";
import { isSlug } from "../../../_ui/slug";

async function loadEdition(slug: string, editionSlug: string) {
  return isSlug(slug) && isSlug(editionSlug) ? getPublishedEdition(slug, editionSlug) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/eventos/[slug]/[edicion]">): Promise<Metadata> {
  const { slug, edicion: editionSlug } = await params;
  const edition = await loadEdition(slug, editionSlug);
  if (!edition) {
    return {};
  }
  return pageMetadata({
    title: `${edition.name} · ${edition.event.name}`,
    description: excerpt(edition.description, 160) || edition.location,
    path: editionPath(edition),
  });
}

function eventJsonLd(edition: PublicEdition, cover: MediaRef | null) {
  const base = getEnv().APP_URL.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: `${edition.name} · ${edition.event.name}`,
    startDate: edition.startsAt.toISOString(),
    ...(edition.endsAt ? { endDate: edition.endsAt.toISOString() } : {}),
    eventStatus: "https://schema.org/EventScheduled",
    ...(edition.location ? { location: { "@type": "Place", name: edition.location } } : {}),
    organizer: { "@type": "Organization", name: t("T-001"), url: base },
    url: `${base}${editionPath(edition)}`,
    ...(cover ? { image: `${base}${mediaUrl(cover.id, 1600)}` } : {}),
    ...(edition.description ? { description: excerpt(edition.description, 300) } : {}),
  };
}

function Organizer({ committee }: { committee: CommitteeRef }) {
  const content = (
    <span className="flex items-center gap-2 text-titulo">
      {committee.logoKey ? (
        <CommitteeLogo slug={committee.logoKey} name={committee.name} size={40} />
      ) : null}
      <span className="font-semibold">{committee.name}</span>
    </span>
  );
  return committee.isPublished ? (
    <Link href={`/comites/${committee.slug}`} className="no-underline">
      {content}
    </Link>
  ) : (
    content
  );
}

function EditionFacts({
  edition,
  organizers,
}: {
  edition: PublicEdition;
  organizers: CommitteeRef[];
}) {
  const [, , organizedBy] = tList("T-307");
  return (
    <dl className="grid gap-x-8 gap-y-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-6 textura-granito sm:grid-cols-[auto_1fr]">
      <EditionWhenWhere
        edition={edition}
        labelClass="eyebrow text-xs text-tinta-suave"
        dateClass="text-lg font-semibold"
        placeClass="text-lg"
      />
      {organizers.length > 0 ? (
        <>
          <dt className="eyebrow text-xs text-tinta-suave">{organizedBy}</dt>
          <dd>
            <ul className="flex list-none flex-wrap gap-4 p-0">
              {organizers.map((committee) => (
                <li key={committee.id}>
                  <Organizer committee={committee} />
                </li>
              ))}
            </ul>
          </dd>
        </>
      ) : null}
    </dl>
  );
}

/** Inscripción propia (ADR-037), con el formulario abierto de esta edición, y la externa. */
async function Registration({ edition, now }: { edition: PublicEdition; now: Date }) {
  const registrationForm = await findOpenRegistrationForm(edition.id, now);
  const actor = registrationForm ? await getActor() : null;
  const alreadyRegistered = actor ? await isRegistered(edition.id, actor.personId) : false;
  return (
    <>
      {alreadyRegistered ? (
        <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
          {t("T-869")}
        </p>
      ) : null}
      {registrationForm && !alreadyRegistered ? (
        <Link href={`/f/${registrationForm.slug}`} className="boton-calido">
          {t("T-019")}
        </Link>
      ) : null}
      {edition.registrationUrl ? (
        <a
          href={edition.registrationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="boton-calido"
        >
          {t("T-020")}
        </a>
      ) : null}
    </>
  );
}

export default async function EditionPage({ params }: PageProps<"/eventos/[slug]/[edicion]">) {
  const { slug, edicion: editionSlug } = await params;
  const edition = await loadEdition(slug, editionSlug);
  if (!edition) {
    notFound();
  }
  const [cover, organizers, nonce] = await Promise.all([
    coverOf(edition),
    listCommitteesByIds(edition.committeeIds),
    headers().then((list) => list.get("x-nonce") ?? undefined),
  ]);
  const now = new Date();
  const isPast = isPastEdition(edition, now);

  return (
    <article>
      <script
        type="application/ld+json"
        nonce={nonce}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD serializado con < escapado, sin datos de personas
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(eventJsonLd(edition, cover)).replace(/</g, "\\u003c"),
        }}
      />
      <Afiche
        variant={isPast ? "paper" : "amarillo"}
        eyebrow={
          <>
            <Link href={`/eventos/${edition.event.slug}`}>
              {t("T-318", { evento: edition.event.name })}
            </Link>
            <EditionStatus past={isPast} />
          </>
        }
        title={edition.name}
        visual={<CoverPanel element="destello" cover={cover} name={edition.name} />}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-8">
            <EditionFacts edition={edition} organizers={organizers} />
            {edition.description.trim() ? <Markdown source={edition.description} /> : null}
          </div>
          <aside className="flex flex-col items-start gap-4">
            {isPast ? null : <Registration edition={edition} now={now} />}
            <a href="/api/ics/publico.ics" className="boton-secundario">
              {t("T-308")}
            </a>
          </aside>
        </div>
      </div>
    </article>
  );
}
