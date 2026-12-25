import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedEvent, listPublishedEditionsOf } from "@/modules/events";
import { BarraTitulo } from "@/shared/brand";
import { t } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowLeftIcon } from "@/shared/ui/icons/ArrowLeftIcon";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../_ui/Afiche";
import { Aviso } from "../../_ui/Aviso";
import { EdicionTarjeta } from "../../_ui/EdicionTarjeta";
import { portadaDe } from "../../_ui/eventos";
import { PanelPortada } from "../../_ui/PanelPortada";
import { isSlug } from "../../_ui/slug";

// Identidad de un evento permanente y sus ediciones publicadas.

async function cargar(slug: string) {
  return isSlug(slug) ? getPublishedEvent(slug) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/eventos/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const evento = await cargar(slug);
  if (!evento) {
    return {};
  }
  return paginaMetadata({
    title: evento.name,
    description: evento.summary,
    path: `/eventos/${evento.slug}`,
  });
}

export default async function EventoPage({ params }: PageProps<"/eventos/[slug]">) {
  const { slug } = await params;
  const evento = await cargar(slug);
  if (!evento) {
    notFound();
  }
  const [ediciones, portada] = await Promise.all([
    listPublishedEditionsOf(evento.id),
    portadaDe(evento),
  ]);
  const now = new Date();
  return (
    <>
      <Afiche
        variante="navy"
        eyebrow={
          <Link href="/eventos" className="portal-regreso">
            <ArrowLeftIcon /> {t("T-304")}
          </Link>
        }
        titulo={evento.name}
        {...(evento.summary ? { bajada: evento.summary } : {})}
        visual={<PanelPortada elemento="estrella" portada={portada} nombre={evento.name} />}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-8 sm:px-6 sm:py-12">
        {evento.description.trim() ? <Markdown source={evento.description} /> : null}

        <section aria-labelledby="ediciones" className="flex flex-col gap-6">
          <BarraTitulo color="amarillo" className="self-start">
            <span id="ediciones">{t("T-305")}</span>
          </BarraTitulo>
          {ediciones.length === 0 ? (
            <Aviso>{t("T-306")}</Aviso>
          ) : (
            <ul className="grid list-none gap-4 p-0 sm:grid-cols-2">
              {ediciones.map((edicion) => (
                <li key={edicion.id}>
                  <EdicionTarjeta edicion={edicion} now={now} />
                </li>
              ))}
            </ul>
          )}
          <p>
            <a href="/api/ics/publico.ics" className="boton-secundario">
              {t("T-308")}
            </a>
          </p>
        </section>
      </div>
    </>
  );
}
