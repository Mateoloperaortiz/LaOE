import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import {
  listBadgeCatalogAdmin,
  listBoostersForTerm,
  listChallengesAdmin,
  listOccasionsForTerm,
  listRevokedWithUsedBooster,
} from "@/modules/participation";
import { getPeopleByIds, searchPeople } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { BadgeCatalog } from "./_ui/BadgeCatalog";
import { BoosterTable, GrantBoosterForm, PersonSearch } from "./_ui/ManualBoosters";
import { SpecialBadgeForm } from "./_ui/SpecialBadgeForm";

// Insignias (ADR-067): catálogo con desbloqueos, alta de ediciones especiales vinculadas a una
// ocasión o a un reto, el bloque de boosters manuales (movido del panel) y la lista de logros
// revocados cuyo booster ya se usó.

export const metadata: Metadata = { title: tList("T-2405")[4] };

export default async function InsigniasPage({
  searchParams,
}: PageProps<"/admin/gamificacion/insignias">) {
  await requireAdminActor("/admin/gamificacion/insignias");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  const q = single(search.q).trim();
  const persona = single(search.persona);
  if (!term) return <NoTerms title={tList("T-2405")[4]} />;
  const [catalog, found, boosters, challenges, occasions, revokedUsed] = await Promise.all([
    listBadgeCatalogAdmin(),
    q ? searchPeople(q) : Promise.resolve([]),
    listBoostersForTerm(term.id),
    listChallengesAdmin({ termId: term.id, page: 1, pageSize: 200 }),
    listOccasionsForTerm(term.id),
    listRevokedWithUsedBooster(term.id),
  ]);
  const people = await getPeopleByIds(
    [...new Set([persona, ...boosters.map((item) => item.personId)])].filter(Boolean),
  );
  const [created, granted, revoked] = tList("T-2548");

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-display-lg">{tList("T-2405")[4]}</h1>
        <TermFilter
          action="/admin/gamificacion/insignias"
          label={tList("T-2565")[0]}
          term={term}
          terms={terms}
        />
      </header>
      <DoneNotice look="blue">{single(search.guardado) === "1" ? created : null}</DoneNotice>

      <BadgeCatalog catalog={catalog} />
      <SpecialBadgeForm
        occasions={occasions.filter((row) => row.status !== "CANCELLED")}
        challenges={challenges.rows.filter((row) => row.status !== "CANCELLED")}
      />
      <section className="flex max-w-3xl flex-col gap-4" aria-labelledby="otorgar-booster-titulo">
        <h2 id="otorgar-booster-titulo" className="text-display-md">
          {t("T-2545")}
        </h2>
        <DoneNotice look="blue">{single(search.otorgado) === "1" ? granted : null}</DoneNotice>
        <DoneNotice look="blue">{single(search.retirado) === "1" ? revoked : null}</DoneNotice>
        <ErrorNotice>{single(search.error)}</ErrorNotice>

        <PersonSearch termId={term.id} query={q} found={found} selected={persona} />
        {persona ? (
          <GrantBoosterForm
            termId={term.id}
            personId={persona}
            name={people.get(persona)?.fullName?.trim()}
          />
        ) : null}

        {boosters.length > 0 ? (
          <BoosterTable termId={term.id} boosters={boosters} people={people} />
        ) : null}
      </section>

      {revokedUsed.length > 0 ? (
        <section className="flex max-w-3xl flex-col gap-3" aria-labelledby="revocadas-titulo">
          <h2 id="revocadas-titulo" className="text-display-md">
            {t("T-2549")}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {revokedUsed.map((item) => (
              <li
                key={item.achievement.id}
                className="rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4 text-sm"
              >
                <span className="font-semibold">{item.personName}</span> · {item.badge.name}{" "}
                {t("T-2482", { nivel: item.badge.level })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
