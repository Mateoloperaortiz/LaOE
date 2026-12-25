import { single } from "@/app/_lib/search";
import { listEditionRefs } from "@/modules/events";
import { editionBudgetsFor } from "@/modules/finance";
import { requireActor } from "@/modules/identity";
import { currentSeatAuthority, myEditionOffices } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { BudgetPanel } from "./Budget";

export default async function MacroeventsPage({ searchParams }: PageProps<"/app/macroeventos">) {
  const actor = await requireActor("/app/macroeventos");
  const [params, offices, authority] = await Promise.all([
    searchParams,
    myEditionOffices(actor.personId),
    currentSeatAuthority(actor.personId, "VP_FINANCE"),
  ]);
  const editions = await listEditionRefs(offices.map((row) => row.editionId));
  const reviews = authority || actor.isAdmin ? await editionBudgetsFor(actor.personId, null) : null;
  const error = single(params.error);
  return (
    <div className="grid min-w-0 gap-5">
      <header className="grid gap-2">
        <h1 className="titulo-pantalla">{t("T-6041")}</h1>
        <p>{t("T-6055")}</p>
      </header>
      {error && <p role="alert">{error}</p>}
      {single(params.guardado) && <output>{t("T-4302")}</output>}
      {!reviews && !editions.size && <p>{t("T-6058")}</p>}
      {Array.from(editions.values()).map((edition) => {
        const roles = offices.filter((row) => row.editionId === edition.id);
        const finance = roles.some((row) => row.roleCode === "FINANZAS");
        return (
          <section
            key={edition.id}
            className="grid gap-3 rounded-tarjeta bg-superficie p-5 sombra-flota"
          >
            <h2 className="titulo-seccion">{edition.name}</h2>
            <p>{roles.map((row) => row.roleLabel).join(" · ")}</p>
            <div className="flex flex-wrap gap-2">
              {finance && (
                <>
                  <Link
                    href={`/app/macroeventos/${edition.id}/presupuesto`}
                    className="boton-primario"
                  >
                    {tList("T-6043")[0]}
                  </Link>
                  <Link
                    href={`/app/macroeventos/${edition.id}/contratos`}
                    className="boton-secundario"
                  >
                    {t("T-5970")}
                  </Link>
                </>
              )}
              {roles.some((row) => row.roleCode === "MERCADEO") && (
                <Link href={`/app/macroeventos/${edition.id}/piezas`} className="boton-primario">
                  {t("T-5900")}
                </Link>
              )}
            </div>
          </section>
        );
      })}
      {reviews && (
        <section className="grid min-w-0 gap-4" id="revision">
          <h2 className="titulo-seccion">{t("T-6042")}</h2>
          {!reviews.length && <p>{t("T-6054")}</p>}
          {reviews.map((row) => (
            <BudgetPanel key={row.id} row={row} admin={actor.isAdmin} decides={!!authority} />
          ))}
        </section>
      )}
    </div>
  );
}
