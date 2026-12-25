import type { Metadata } from "next";
import { excerpt } from "@/modules/content";
import { listPublishedCommittees } from "@/modules/people";
import { Cartel, feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { stripAccents } from "@/shared/lib/accents";
import { paginaMetadata } from "@/shared/lib/seo";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche } from "../_ui/Afiche";
import { findOpenAdmission, PortalCierre } from "../_ui/PortalCierre";

export const metadata: Metadata = paginaMetadata({
  title: t("T-309"),
  description: t("T-022"),
  path: "/comites",
});

// Los comités publicados, cada uno como cartel con su logo tintado; el roster nunca se muestra.
export default async function ComitesPage({ searchParams }: PageProps<"/comites">) {
  const [comites, params, admision] = await Promise.all([
    listPublishedCommittees(),
    searchParams,
    findOpenAdmission(),
  ]);
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 120);
  const normalize = (value: string) => stripAccents(value).toLocaleLowerCase("es");
  const matching = comites
    .map((comite, index) => ({ comite, index }))
    .filter(({ comite }) => normalize(`${comite.name} ${comite.slug}`).includes(normalize(q)));
  return (
    <>
      <Afiche
        variante="azul"
        titulo={t("T-309")}
        bajada={t("T-022")}
        className="portal-directory"
        visual={
          <search aria-label={t("T-1544")}>
            <ActionForm key={q} action="/comites" method="get" className="portal-committee-search">
              <label>
                {t("T-1544")}
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  maxLength={120}
                  aria-describedby="comites-search-help"
                />
              </label>
              <button type="submit" className="boton-primario">
                {t("T-1545")}
              </button>
              {q ? (
                <Link href="/comites" className="boton-secundario">
                  {t("T-1474")}
                </Link>
              ) : null}
            </ActionForm>

            <p id="comites-search-help" className="mt-3 text-sm">
              {t(q ? "T-1546" : "T-5558")}
            </p>
          </search>
        }
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <output className="text-sm font-semibold">
          {q
            ? t("T-1547", { n: matching.length, total: comites.length })
            : t("T-5551", { n: comites.length })}
        </output>
        {matching.length === 0 ? (
          <p className="rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-6 textura-granito">
            {t(q ? "T-1550" : "T-1551")}
          </p>
        ) : null}
        <ul
          className="grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3"
          aria-label={t("T-309")}
        >
          {matching.map(({ comite, index }) => {
            const resumen = excerpt(comite.presentation ?? "", 120);
            return (
              <li key={comite.id}>
                <Link
                  href={`/comites/${comite.slug}`}
                  className="portal-committee-link block no-underline"
                >
                  <Cartel
                    variante={feedVariant(index)}
                    nivel="h2"
                    titulo={comite.name}
                    eyebrow={comite.slug.toLocaleUpperCase("es")}
                    isotipo={!comite.logoKey}
                    {...(comite.logoKey
                      ? { comite: { slug: comite.logoKey, name: comite.name } }
                      : {})}
                    {...(resumen ? { subtitulo: resumen } : {})}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <PortalCierre admision={admision} directorio />
    </>
  );
}
