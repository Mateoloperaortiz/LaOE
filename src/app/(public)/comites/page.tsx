import type { Metadata } from "next";
import { excerpt } from "@/modules/content";
import { listPublishedCommittees } from "@/modules/people";
import { Cartel, feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { stripAccents } from "@/shared/lib/accents";
import { pageMetadata } from "@/shared/lib/seo";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Afiche } from "../_ui/Afiche";
import { findOpenAdmission } from "../_ui/open-admission";
import { PortalClosing } from "../_ui/PortalClosing";

export const metadata: Metadata = pageMetadata({
  title: t("T-309"),
  description: t("T-022"),
  path: "/comites",
});

function CommitteeSearch({ q }: { q: string }) {
  return (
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
  );
}

// Los comités publicados, cada uno como cartel con su logo tintado; el roster nunca se muestra.
export default async function CommitteesPage({ searchParams }: PageProps<"/comites">) {
  const [committees, params, admission] = await Promise.all([
    listPublishedCommittees(),
    searchParams,
    findOpenAdmission(),
  ]);
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 120);
  const normalize = (value: string) => stripAccents(value).toLocaleLowerCase("es");
  const matching = committees
    .map((committee, index) => ({ committee, index }))
    .filter(({ committee }) =>
      normalize(`${committee.name} ${committee.slug}`).includes(normalize(q)),
    );
  return (
    <>
      <Afiche
        variant="azul"
        title={t("T-309")}
        lead={t("T-022")}
        className="portal-directory"
        visual={<CommitteeSearch q={q} />}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <output className="text-sm font-semibold">
          {q
            ? t("T-1547", { n: matching.length, total: committees.length })
            : t("T-5551", { n: committees.length })}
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
          {matching.map(({ committee, index }) => (
            <li key={committee.id}>
              <Link
                href={`/comites/${committee.slug}`}
                className="portal-committee-link block no-underline"
              >
                <Cartel
                  variant={feedVariant(index)}
                  level="h2"
                  title={committee.name}
                  eyebrow={committee.slug.toLocaleUpperCase("es")}
                  isotype={!committee.logoKey}
                  {...(committee.logoKey
                    ? { committee: { slug: committee.logoKey, name: committee.name } }
                    : {})}
                  subtitle={excerpt(committee.presentation ?? "", 120)}
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <PortalClosing admission={admission} inDirectory />
    </>
  );
}
