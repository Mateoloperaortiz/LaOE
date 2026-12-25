import type { Metadata } from "next";
import { getEnv } from "@/env";
import { listPublicAnnouncements } from "@/modules/content";
import {
  findNextPublicEdition,
  findNextPublicEditions,
  listPublishedEvents,
} from "@/modules/events";
import { listPublishedCommittees } from "@/modules/people";
import { BarraTitulo, feedVariant } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { AnuncioCartel, SinAnuncios } from "./_ui/AnuncioCartel";
import { EventosLista } from "./_ui/EventosLista";
import { conPortadas, portadaDe, rutaEdicion } from "./_ui/eventos";
import { portadaMomento } from "./_ui/momento";
import { PortadaTitular } from "./_ui/PortadaTitular";
import { findOpenAdmission, PortalCierre } from "./_ui/PortalCierre";
import { ProximoEncuentro } from "./_ui/ProximoEncuentro";

export const metadata: Metadata = {
  ...paginaMetadata({ title: t("T-002"), description: t("T-003"), path: "/" }),
  // El inicio conserva el nombre del sitio como título de pestaña; el titular va a Open Graph.
  title: { absolute: t("T-001") },
};

type Comite = Awaited<ReturnType<typeof listPublishedCommittees>>[number];

function FranjaComites({ comites }: { comites: Comite[] }) {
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
          {comites.map((comite) => (
            <li key={comite.slug}>
              <Link href={`/comites/${comite.slug}`}>{comite.name}</Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Cifras() {
  const [anio, desdeAnio, cuantosComites, deComites, cuantosEventos, deEventos] = tList("T-5037");
  const cifras = [
    [anio, desdeAnio],
    [cuantosComites, deComites],
    [cuantosEventos, deEventos],
  ];
  return (
    <ul aria-label={t("T-5038")} className="portal-cifras">
      {cifras.map(([cifra, rotulo]) => (
        <li key={rotulo}>
          <span className="portal-cifra">{cifra}</span>
          <span>{rotulo}</span>
        </li>
      ))}
    </ul>
  );
}

// Inicio (ADR-189).
export default async function HomePage() {
  const [anuncios, eventos, proximas, proximo, admision, comites] = await Promise.all([
    listPublicAnnouncements(3),
    listPublishedEvents(),
    findNextPublicEditions(),
    findNextPublicEdition(),
    findOpenAdmission(),
    listPublishedCommittees(),
  ]);
  const momento = portadaMomento({
    admisionAbierta: Boolean(admision),
    proximoInicio: proximo?.startsAt ?? null,
    now: new Date(),
    timeZone: getEnv().APP_TIMEZONE,
  });
  const [conPortada, portadaProximo] = await Promise.all([
    conPortadas(eventos),
    proximo ? portadaDe(proximo) : null,
  ]);
  return (
    <>
      <PortadaTitular
        momento={momento}
        admision={admision}
        proximo={proximo}
        portadaProximo={portadaProximo}
      />
      {comites.length > 0 ? <FranjaComites comites={comites} /> : null}
      <div className="portal-home mx-auto flex max-w-6xl flex-col px-4 sm:px-6">
        <Cifras />

        {proximo && momento.tipo !== "evento" ? (
          <ProximoEncuentro edicion={proximo} portada={portadaProximo} />
        ) : null}

        <section aria-labelledby="macroeventos" className="flex flex-col gap-8">
          <BarraTitulo color="azul" className="self-start">
            <span id="macroeventos">{t("T-006")}</span>
          </BarraTitulo>
          <p className="max-w-prose text-lg">{t("T-014")}</p>
          <EventosLista eventos={conPortada} proximas={proximas} />
          <Link href="/eventos" className="boton-secundario self-start">
            {t("T-317")}
          </Link>
        </section>

        <section aria-labelledby="cartelera" className="flex flex-col gap-8">
          <BarraTitulo color="amarillo" className="self-start">
            <span id="cartelera">{t("T-007")}</span>
          </BarraTitulo>
          {anuncios.length === 0 ? (
            <SinAnuncios />
          ) : (
            <>
              <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
                {anuncios.map((anuncio, index) => (
                  <li key={anuncio.id}>
                    <AnuncioCartel anuncio={anuncio} variante={feedVariant(index + 1)} />
                  </li>
                ))}
              </ul>
              <Link href="/cartelera" className="boton-secundario self-start">
                {t("T-316")}
              </Link>
            </>
          )}
        </section>
      </div>
      <PortalCierre
        admision={admision}
        lema={momento.tipo === "convocatoria"}
        {...(momento.tipo === "evento" && proximo ? { evento: rutaEdicion(proximo) } : {})}
      />
    </>
  );
}
