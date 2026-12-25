import type { Metadata } from "next";
import { BarSection } from "@/app/_ui/BarSection";
import { getEnv } from "@/env";
import { listPublicAnnouncements } from "@/modules/content";
import {
  findNextPublicEdition,
  findNextPublicEditions,
  listPublishedEvents,
} from "@/modules/events";
import { listPublishedCommittees } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { AnnouncementGrid } from "./_ui/AnnouncementGrid";
import { EventList } from "./_ui/EventosLista";
import { coverOf, editionPath, withCovers } from "./_ui/eventos";
import { homeMoment } from "./_ui/momento";
import { HomeHero } from "./_ui/PortadaTitular";
import { findOpenAdmission, PortalClosing } from "./_ui/PortalCierre";
import { NextEdition } from "./_ui/ProximoEncuentro";

export const metadata: Metadata = {
  ...pageMetadata({ title: t("T-002"), description: t("T-003"), path: "/" }),
  // El inicio conserva el nombre del sitio como título de pestaña; el titular va a Open Graph.
  title: { absolute: t("T-001") },
};

type Committee = Awaited<ReturnType<typeof listPublishedCommittees>>[number];

function CommitteeStrip({ committees }: { committees: Committee[] }) {
  return (
    <section
      aria-label={t("T-309")}
      className="cartel portal-afiche portal-franja"
      data-variante="amarillo"
    >
      <div className="portal-afiche-inner">
        <div className="portal-franja-titulo">
          <p>{t("T-5552")}</p>
          <Link href="/comites">
            {t("T-5557")} <ArrowRightIcon />
          </Link>
        </div>
        <ul>
          {committees.map((committee) => (
            <li key={committee.slug}>
              <Link href={`/comites/${committee.slug}`}>{committee.name}</Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function KeyFigures() {
  const [
    foundingYear,
    foundingYearLabel,
    committeeCount,
    committeeCountLabel,
    eventCount,
    eventCountLabel,
  ] = tList("T-5037");
  const figures = [
    [foundingYear, foundingYearLabel],
    [committeeCount, committeeCountLabel],
    [eventCount, eventCountLabel],
  ];
  return (
    <ul aria-label={t("T-5038")} className="portal-cifras">
      {figures.map(([figure, label]) => (
        <li key={label}>
          <span className="portal-cifra">{figure}</span>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

// Inicio (ADR-189).
export default async function HomePage() {
  const [announcements, events, nextEditions, nextEdition, admission, committees] =
    await Promise.all([
      listPublicAnnouncements(3),
      listPublishedEvents(),
      findNextPublicEditions(),
      findNextPublicEdition(),
      findOpenAdmission(),
      listPublishedCommittees(),
    ]);
  const moment = homeMoment({
    admissionOpen: Boolean(admission),
    nextStart: nextEdition?.startsAt ?? null,
    now: new Date(),
    timeZone: getEnv().APP_TIMEZONE,
  });
  const [eventsWithCover, nextEditionCover] = await Promise.all([
    withCovers(events),
    nextEdition ? coverOf(nextEdition) : null,
  ]);
  return (
    <>
      <HomeHero
        moment={moment}
        admission={admission}
        nextEdition={nextEdition}
        nextCover={nextEditionCover}
      />
      {committees.length > 0 ? <CommitteeStrip committees={committees} /> : null}
      <div className="portal-home mx-auto flex max-w-6xl flex-col px-4 sm:px-6">
        <KeyFigures />

        {nextEdition && moment.tipo !== "evento" ? (
          <NextEdition edition={nextEdition} cover={nextEditionCover} />
        ) : null}

        <BarSection id="macroeventos" color="azul" title={t("T-006")} gap={8}>
          <p className="max-w-prose text-lg">{t("T-014")}</p>
          <EventList events={eventsWithCover} nextEditions={nextEditions} />
          <Link href="/eventos" className="boton-secundario self-start">
            {t("T-317")}
          </Link>
        </BarSection>

        <BarSection id="cartelera" color="amarillo" title={t("T-007")} gap={8}>
          <AnnouncementGrid announcements={announcements} colorOffset={1} />
          {announcements.length > 0 ? (
            <Link href="/cartelera" className="boton-secundario self-start">
              {t("T-316")}
            </Link>
          ) : null}
        </BarSection>
      </div>
      <PortalClosing
        admission={admission}
        showMotto={moment.tipo === "convocatoria"}
        {...(moment.tipo === "evento" && nextEdition
          ? { eventPath: editionPath(nextEdition) }
          : {})}
      />
    </>
  );
}
