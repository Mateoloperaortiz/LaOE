import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { loadPermanence } from "@/app/_reads/permanence";
import { requireActor } from "@/modules/identity";
import { PermanenceBreakdown } from "@/modules/permanence/components/PermanenceBreakdown";
import { hasProjection, visibleNotices } from "@/modules/permanence/components/projection";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { EmptyMessage } from "../_ui/EmptyMessage";
import { NoTerm } from "../_ui/NoTerm";
import { TermForm } from "../_ui/TermForm";
import { History } from "./_ui/History";
import { Notices } from "./_ui/Notices";
import { PendingSteps } from "./_ui/PendingSteps";
import { PermanenceRoute } from "./_ui/PermanenceRoute";
import { Sanctions } from "./_ui/Sanctions";

// Permanencia del miembro (ADR-036): el resultado por comité se calcula en vivo mientras el semestre
// está abierto y queda congelado al cerrar.

export const metadata: Metadata = { title: t("T-110") };

export default async function PermanencePage({ searchParams }: PageProps<"/app/permanencia">) {
  const actor = await requireActor("/app/permanencia");
  const search = await searchParams;
  const loaded = await loadPermanence(actor.personId, single(search.semestre));
  if (!loaded) {
    return <NoTerm title={t("T-110")} />;
  }
  const { terms, term, closed, view, committeeNames, personNames } = loaded;
  const { pendingSteps, history, sanctions, suspendedUntil } = loaded;
  const notices = actor.membershipStatus === "ON_LEAVE" || !view ? [] : visibleNotices(view);
  const result = view?.result;
  const projected = result?.results.filter((item) => hasProjection(result, item, closed)) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="titulo-pantalla">{t("T-110")}</h1>
          <p className="max-w-prose text-tinta-secundaria">
            {closed ? t("T-698", { término: term.code }) : t("T-5310")}
          </p>
        </div>
        <TermForm
          terms={terms}
          selected={term.id}
          action="/app/permanencia"
          look={{
            form: "flex flex-wrap items-center gap-2 text-sm",
            label: "font-semibold",
            select: "min-h-11 rounded-xl border border-borde bg-fondo px-3 py-1 text-tinta",
            button: "boton-secundario min-h-11 px-3 py-1 text-sm",
          }}
        />
      </header>

      <Notices notices={notices} committeeNames={committeeNames} />

      {result?.expulsionWarning ? (
        <p role="alert" className="rounded-xl bg-oe-orange px-4 py-3 font-semibold text-oe-navy">
          {t("T-2238")}
        </p>
      ) : null}
      <Sanctions sanctions={sanctions} suspendedUntil={suspendedUntil} />
      {pendingSteps.length > 0 ? <PendingSteps steps={pendingSteps} /> : null}

      {projected.length > 0 ? (
        <PermanenceRoute results={projected} committeeNames={committeeNames} />
      ) : null}
      {result ? (
        <PermanenceBreakdown
          result={result}
          closed={closed}
          committeeNames={committeeNames}
          personNames={personNames}
          generalMissing={result.general.length === 0 && result.evaluated}
          voice="self"
        />
      ) : (
        <EmptyMessage text={t("T-548")} />
      )}
      {history.length > 0 ? <History interactions={history} /> : null}
      <p className="text-sm text-tinta-suave">
        {t("T-796", { fecha: formatDateTime(view?.computedAt ?? new Date()) })}
      </p>
    </div>
  );
}
