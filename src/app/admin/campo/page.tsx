import type { Metadata } from "next";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { single } from "@/app/_lib/search";
import { getFieldDay } from "@/app/_reads/field-day";
import { requestStatusLabel } from "@/modules/crm";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { CardGroup, CompetitionCard, ExcuseCard, LoanCard, OccasionCard } from "./_ui/Cards";

// El modo de campo (ADR-168): en el celular, lo que se hace de pie hoy y el actor puede operar, cada
// cosa con el paso a su pantalla de siempre.

const [title, intro] = tList("T-4909");
export const metadata: Metadata = { title: title };

export default async function FieldDayPage({ searchParams }: PageProps<"/admin/campo">) {
  const roles = await requireAdminAreaRoles("/admin/campo");
  const search = await searchParams;
  const decision = single(search.decidida);
  const {
    operable,
    counts,
    excuses,
    porEntregar: toHandOver,
    porRecibir: toReceive,
    onlyOpen,
    nothing,
  } = await getFieldDay(roles);

  return (
    <div className="admin-campo mx-auto flex w-full max-w-lg flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-display-lg">{title}</h1>
        <p className="text-tinta-secundaria">{intro}</p>
      </header>

      {decision ? (
        <output className="admin-feedback block rounded-xl bg-oe-yellow-soft px-4 py-3 text-sm font-semibold text-oe-navy">
          {t("T-1008", {
            estado: requestStatusLabel(
              decision === "APPROVED" ? "APPROVED" : "REJECTED",
            ).toLowerCase(),
          })}
        </output>
      ) : null}
      <ErrorNotice>{single(search.error)}</ErrorNotice>

      {nothing ? <p className="admin-campo-vacio">{t("T-4914")}</p> : null}
      <CardGroup id="campo-ocasiones" title={tList("T-4910")[0]}>
        {operable.map((item, index) => (
          <OccasionCard key={item.id} occasion={item} counts={counts[index]} />
        ))}
      </CardGroup>
      <CardGroup id="campo-excusas" title={tList("T-4912")[0]}>
        {excuses.rows.map((row) => (
          <ExcuseCard key={row.id} excuse={row} />
        ))}
      </CardGroup>
      <CardGroup id="campo-games" title={tList("T-4913")[0]}>
        {roles.competitions.map((item) => (
          <CompetitionCard key={item.competitionId} competition={item} />
        ))}
      </CardGroup>
      <CardGroup id="campo-inventario" title={tList("T-5070")[0]}>
        {[...toHandOver, ...toReceive].map((row) => (
          <LoanCard key={row.id} loan={row} />
        ))}
      </CardGroup>

      {onlyOpen ? (
        <div className="admin-campo-barra">
          <Link href={`/admin/ocasiones/${onlyOpen.id}/anfitrion`} className="boton-primario">
            {t("T-4915")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
