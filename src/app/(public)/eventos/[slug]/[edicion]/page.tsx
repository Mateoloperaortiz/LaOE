import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getEnv } from "@/env";
import { excerpt, type MediaRef } from "@/modules/content";
import { getPublishedEdition, type PublicEdition } from "@/modules/events";
import { findOpenRegistrationForm, isRegistered } from "@/modules/forms";
import { getActor } from "@/modules/identity";
import { type CommitteeRef, listCommitteesByIds } from "@/modules/people";
import { Insignia, LogoComite } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { mediaUrl } from "@/shared/lib/media";
import { paginaMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../../_ui/Afiche";
import { edicionPasada, portadaDe, rutaEdicion } from "../../../_ui/eventos";
import { PanelPortada } from "../../../_ui/PanelPortada";
import { isSlug } from "../../../_ui/slug";

// Micrositio de una edición: cuándo, dónde, quiénes organizan, inscripción externa y descripción.

async function cargar(slug: string, edicion: string) {
  return isSlug(slug) && isSlug(edicion) ? getPublishedEdition(slug, edicion) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/eventos/[slug]/[edicion]">): Promise<Metadata> {
  const { slug, edicion: edicionSlug } = await params;
  const edicion = await cargar(slug, edicionSlug);
  if (!edicion) {
    return {};
  }
  return paginaMetadata({
    title: `${edicion.name} · ${edicion.event.name}`,
    description: excerpt(edicion.description, 160) || edicion.location,
    path: rutaEdicion(edicion),
  });
}

function eventoJsonLd(edicion: PublicEdition, portada: MediaRef | null) {
  const base = getEnv().APP_URL.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: `${edicion.name} · ${edicion.event.name}`,
    startDate: edicion.startsAt.toISOString(),
    ...(edicion.endsAt ? { endDate: edicion.endsAt.toISOString() } : {}),
    eventStatus: "https://schema.org/EventScheduled",
    ...(edicion.location ? { location: { "@type": "Place", name: edicion.location } } : {}),
    organizer: { "@type": "Organization", name: t("T-001"), url: base },
    url: `${base}${rutaEdicion(edicion)}`,
    ...(portada ? { image: `${base}${mediaUrl(portada.id, 1600)}` } : {}),
    ...(edicion.description ? { description: excerpt(edicion.description, 300) } : {}),
  };
}

function Organizador({ comite }: { comite: CommitteeRef }) {
  const contenido = (
    <span className="flex items-center gap-2 text-titulo">
      {comite.logoKey ? <LogoComite slug={comite.logoKey} name={comite.name} size={40} /> : null}
      <span className="font-semibold">{comite.name}</span>
    </span>
  );
  return comite.isPublished ? (
    <Link href={`/comites/${comite.slug}`} className="no-underline">
      {contenido}
    </Link>
  ) : (
    contenido
  );
}

export default async function EdicionPage({ params }: PageProps<"/eventos/[slug]/[edicion]">) {
  const { slug, edicion: edicionSlug } = await params;
  const edicion = await cargar(slug, edicionSlug);
  if (!edicion) {
    notFound();
  }
  const [portada, organizadores, nonce] = await Promise.all([
    portadaDe(edicion),
    listCommitteesByIds(edicion.committeeIds),
    headers().then((list) => list.get("x-nonce") ?? undefined),
  ]);
  const now = new Date();
  const pasada = edicionPasada(edicion, now);
  // Inscripción propia (ADR-037): el formulario abierto con la acción de esta edición.
  const formularioInscripcion = pasada ? null : await findOpenRegistrationForm(edicion.id, now);
  const actor = formularioInscripcion ? await getActor() : null;
  const yaInscrito = actor ? await isRegistered(edicion.id, actor.personId) : false;
  const [cuando, donde, organizan] = tList("T-307");

  return (
    <article>
      <script
        type="application/ld+json"
        nonce={nonce}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD serializado con < escapado, sin datos de personas
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(eventoJsonLd(edicion, portada)).replace(/</g, "\\u003c"),
        }}
      />
      <Afiche
        variante={pasada ? "paper" : "amarillo"}
        eyebrow={
          <>
            <Link href={`/eventos/${edicion.event.slug}`}>
              {t("T-318", { evento: edicion.event.name })}
            </Link>
            <Insignia fondo={pasada ? "paper" : "amarillo"}>
              {pasada ? t("T-312") : t("T-311")}
            </Insignia>
          </>
        }
        titulo={edicion.name}
        visual={<PanelPortada elemento="destello" portada={portada} nombre={edicion.name} />}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-8">
            <dl className="grid gap-x-8 gap-y-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-6 textura-granito sm:grid-cols-[auto_1fr]">
              <dt className="eyebrow text-xs text-tinta-suave">{cuando}</dt>
              <dd className="text-lg font-semibold">
                {formatDateRange(edicion.startsAt, edicion.endsAt)}
              </dd>
              {edicion.location ? (
                <>
                  <dt className="eyebrow text-xs text-tinta-suave">{donde}</dt>
                  <dd className="text-lg">{edicion.location}</dd>
                </>
              ) : null}
              {organizadores.length > 0 ? (
                <>
                  <dt className="eyebrow text-xs text-tinta-suave">{organizan}</dt>
                  <dd>
                    <ul className="flex list-none flex-wrap gap-4 p-0">
                      {organizadores.map((comite) => (
                        <li key={comite.id}>
                          <Organizador comite={comite} />
                        </li>
                      ))}
                    </ul>
                  </dd>
                </>
              ) : null}
            </dl>
            {edicion.description.trim() ? <Markdown source={edicion.description} /> : null}
          </div>
          <aside className="flex flex-col items-start gap-4">
            {formularioInscripcion ? (
              yaInscrito ? (
                <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
                  {t("T-869")}
                </p>
              ) : (
                <Link href={`/f/${formularioInscripcion.slug}`} className="boton-calido">
                  {t("T-019")}
                </Link>
              )
            ) : null}
            {edicion.registrationUrl && !pasada ? (
              <a
                href={edicion.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="boton-calido"
              >
                {t("T-020")}
              </a>
            ) : null}
            <a href="/api/ics/publico.ics" className="boton-secundario">
              {t("T-308")}
            </a>
          </aside>
        </div>
      </div>
    </article>
  );
}
