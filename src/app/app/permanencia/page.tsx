import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { getOnboarding, listInteractions } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import {
  getPeopleByIds,
  listCommitteesByIds,
  listSanctionsForPerson,
  sanctionStateFor,
} from "@/modules/people";
import { getPersonPermanence, resultEvaluatorIds } from "@/modules/permanence";
import { Desglose } from "@/modules/permanence/components/Desglose";
import { hasProjection, visibleNotices } from "@/modules/permanence/components/projection";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { Vacio } from "../_ui/Vacio";
import { History } from "./_ui/History";
import { Notices } from "./_ui/Notices";
import { PendingSteps } from "./_ui/PendingSteps";
import { Ruta } from "./_ui/Ruta";
import { Sanctions } from "./_ui/Sanctions";

// Permanencia del miembro (ADR-036): el resultado por comité se calcula en vivo mientras el semestre
// está abierto y queda congelado al cerrar.

export const metadata: Metadata = { title: t("T-110") };

export default async function PermanenciaPage({ searchParams }: PageProps<"/app/permanencia">) {
  const actor = await requireActor("/app/permanencia");
  const search = await searchParams;
  const [terms, current] = await Promise.all([listAllTerms(), getCurrentTerm()]);
  const term = terms.find((item) => item.id === single(search.semestre)) ?? current;
  if (!term) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-display-lg">{t("T-110")}</h1>
        <Vacio texto={t("T-548")} />
      </div>
    );
  }
  const view = await getPersonPermanence(actor.personId, term);
  const notices = actor.membershipStatus === "ON_LEAVE" || !view ? [] : visibleNotices(view);
  const result = view?.result;
  const committeeIds = result?.results.map((item) => item.committeeId) ?? [];
  // La suspensión de derechos se lee de people, que es quien la decide (ADR-060): la página no la
  // recalcula a partir de la lista de sanciones.
  const [committees, people, onboarding, history, sanctions, { suspendedUntil }] =
    await Promise.all([
      listCommitteesByIds(committeeIds),
      getPeopleByIds(result ? resultEvaluatorIds(result) : []),
      result?.isNew && term.id === current?.id ? getOnboarding(actor.personId, term.id) : null,
      listInteractions(actor.personId, "PERMANENCE", 30),
      listSanctionsForPerson(actor.personId),
      sanctionStateFor(actor.personId),
    ]);
  const committeeNames = new Map(committees.map((item) => [item.id, item.name]));
  const personNames = new Map([...people.values()].map((item) => [item.id, item.fullName]));
  const closed = term.permanenceClosedAt !== null;
  const projected = result?.results.filter((item) => hasProjection(result, item, closed)) ?? [];
  const pendingSteps = onboarding?.filter((step) => !step.doneAt) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="titulo-pantalla">{t("T-110")}</h1>
          <p className="max-w-prose text-tinta-secundaria">
            {closed ? t("T-698", { término: term.code }) : t("T-5310")}
          </p>
        </div>
        <ActionForm
          key={term.id}
          action="/app/permanencia"
          method="get"
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          <label htmlFor="semestre" className="font-semibold">
            {t("T-550")}
          </label>
          <select
            id="semestre"
            name="semestre"
            defaultValue={term.id}
            className="min-h-11 rounded-xl border border-borde bg-fondo px-3 py-1 text-tinta"
          >
            {terms.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
          </select>
          <button type="submit" className="boton-secundario min-h-11 px-3 py-1 text-sm">
            {t("T-250")}
          </button>
        </ActionForm>
      </header>

      <Notices notices={notices} committeeNames={committeeNames} />

      {result?.expulsionWarning ? (
        <p role="alert" className="rounded-xl bg-oe-orange px-4 py-3 font-semibold text-oe-navy">
          {t("T-2238")}
        </p>
      ) : null}
      <Sanctions sanctions={sanctions} suspendedUntil={suspendedUntil} />
      {pendingSteps.length > 0 ? <PendingSteps steps={pendingSteps} /> : null}

      {projected.length > 0 ? <Ruta results={projected} committeeNames={committeeNames} /> : null}
      {result ? (
        <Desglose
          result={result}
          closed={closed}
          committeeNames={committeeNames}
          personNames={personNames}
          generalMissing={result.general.length === 0 && result.evaluated}
          voice="self"
        />
      ) : (
        <Vacio texto={t("T-548")} />
      )}
      {history.length > 0 ? <History interactions={history} /> : null}
      <p className="text-sm text-tinta-suave">
        {t("T-796", { fecha: formatDateTime(view?.computedAt ?? new Date()) })}
      </p>
    </div>
  );
}
