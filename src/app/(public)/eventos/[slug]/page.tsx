import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BarSection } from "@/app/_ui/BarSection";
import { getPublishedEvent, listPublishedEditionsOf } from "@/modules/events";
import { t } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowLeftIcon } from "@/shared/ui/icons/ArrowLeftIcon";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../_ui/Afiche";
import { CoverPanel } from "../../_ui/CoverPanel";
import { EditionCard } from "../../_ui/EditionCard";
import { coverOf } from "../../_ui/event-covers";
import { Notice } from "../../_ui/Notice";
import { isSlug } from "../../_ui/slug";

async function loadEvent(slug: string) {
  return isSlug(slug) ? getPublishedEvent(slug) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/eventos/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = await loadEvent(slug);
  if (!event) {
    return {};
  }
  return pageMetadata({
    title: event.name,
    description: event.summary,
    path: `/eventos/${event.slug}`,
  });
}

export default async function EventPage({ params }: PageProps<"/eventos/[slug]">) {
  const { slug } = await params;
  const event = await loadEvent(slug);
  if (!event) {
    notFound();
  }
  const [editions, cover] = await Promise.all([listPublishedEditionsOf(event.id), coverOf(event)]);
  const now = new Date();
  return (
    <>
      <Afiche
        variant="navy"
        eyebrow={
          <Link href="/eventos" className="portal-regreso">
            <ArrowLeftIcon /> {t("T-304")}
          </Link>
        }
        title={event.name}
        lead={event.summary}
        visual={<CoverPanel element="estrella" cover={cover} name={event.name} />}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-8 sm:px-6 sm:py-12">
        {event.description.trim() ? <Markdown source={event.description} /> : null}

        <BarSection id="ediciones" color="amarillo" title={t("T-305")}>
          {editions.length === 0 ? (
            <Notice>{t("T-306")}</Notice>
          ) : (
            <ul className="grid list-none gap-4 p-0 sm:grid-cols-2">
              {editions.map((edition) => (
                <li key={edition.id}>
                  <EditionCard edition={edition} now={now} />
                </li>
              ))}
            </ul>
          )}
          <p>
            <a href="/api/ics/publico.ics" className="boton-secundario">
              {t("T-308")}
            </a>
          </p>
        </BarSection>
      </div>
    </>
  );
}
