import { createId } from "@paralleldrive/cuid2";
import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { getMacroeventEdition } from "@/modules/events";
import { editionBudgetsFor } from "@/modules/finance";
import { requireActor } from "@/modules/identity";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { BudgetPanel } from "../../Budget";
import { NewBudget } from "../../NewBudget";

export default async function Page({
  params,
  searchParams,
}: PageProps<"/app/macroeventos/[editionId]/presupuesto">) {
  const { editionId } = await params;
  const actor = await requireActor(`/app/macroeventos/${editionId}/presupuesto`);
  const budgets = await editionBudgetsFor(actor.personId, editionId).catch((error) => {
    if (error instanceof DomainError) notFound();
    throw error;
  });
  const edition = await getMacroeventEdition(editionId);
  if (!edition) notFound();
  const query = await searchParams;
  const error = single(query.error);
  return (
    <div className="grid min-w-0 gap-5">
      <header className="grid gap-2">
        <Link href="/app/macroeventos" className="text-enlace underline">
          {t("T-5976")}
        </Link>
        <h1 className="titulo-pantalla">{tList("T-6043")[0]}</h1>
        <strong>{edition.name}</strong>
        <p>{t("T-6049")}</p>
      </header>
      {error && <p role="alert">{error}</p>}
      {single(query.guardado) && <output>{t("T-4302")}</output>}
      {!budgets.some((row) => row.status !== "REJECTED") && (
        <NewBudget id={createId()} edition={editionId} />
      )}
      {budgets.length > 1 && <h2 className="titulo-seccion">{t("T-6053")}</h2>}
      {budgets.map((row) => (
        <BudgetPanel key={row.id} row={row} owner />
      ))}
    </div>
  );
}
