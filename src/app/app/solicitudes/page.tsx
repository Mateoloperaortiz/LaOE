import type { Metadata } from "next";
import { type SearchParams, single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { t, tList } from "@/shared/copy";
import { Vacio } from "../_ui/Vacio";
import { RequestCard } from "./_ui/RequestCard";
import { RequestMenu } from "./_ui/RequestMenu";
import { RequestResult } from "./_ui/RequestResult";
import { requestTypes } from "./form-state";
import { requestOptions } from "./options";
import { RequestForm } from "./RequestForm";

export const metadata: Metadata = { title: t("T-138") };

export default async function SolicitudesPage({ searchParams }: PageProps<"/app/solicitudes">) {
  const actor = await requireActor("/app/solicitudes");
  const search: SearchParams = await searchParams;
  const selected = requestTypes[single(search.tipo)];
  const error = single(search.error);
  const { requests, membership, mine, committees, policy, occasionOptions, causeOptions } =
    await requestOptions(actor.personId, selected);
  const kinds = tList("T-139");
  const kindLabels = tList("T-894");
  const isActive = membership?.status === "ACTIVE";
  const mineIds = new Set(mine.committees.map((row) => row.committeeId));
  // Se puede tener más de una excusa en revisión; de los demás trámites, uno a la vez.
  const pending = new Set(
    requests
      .filter((row) => row.status === "PENDING" && row.kind !== "EXCUSE")
      .map((row) => row.kind),
  );
  // Conservar el contexto del historial al abrir, cambiar y cerrar el trámite.
  function href(extra: Record<string, string> = {}, section = ""): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) {
      if (!["tipo", "error", "enviada", "retirada"].includes(key) && value !== undefined) {
        for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
      }
    }
    for (const [key, value] of Object.entries(extra)) query.set(key, value);
    return `/app/solicitudes${query.size ? `?${query}` : ""}${section ? `#${section}` : ""}`;
  }
  const options = [
    {
      type: "excusa",
      kind: "EXCUSE",
      title: kinds[3],
      label: kindLabels[3],
      explanation: t("T-2221"),
    },
    {
      type: "licencia",
      kind: "LEAVE",
      title: kinds[0],
      label: kindLabels[0],
      explanation: t("T-882"),
    },
    {
      type: "cambio",
      kind: "TRANSFER",
      title: kinds[2],
      label: kindLabels[2],
      explanation: t("T-883"),
    },
    {
      type: "retiro",
      kind: "RESIGNATION",
      title: kinds[1],
      label: kindLabels[1],
      explanation: t("T-143"),
    },
  ] as const;
  const activeOption = options.find((option) => option.kind === selected);
  const initialOccasionId = occasionOptions.some((item) => item.id === single(search.ocasion))
    ? single(search.ocasion)
    : "";

  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
      <header className="flex flex-col gap-2 lg:col-span-2">
        <h1 className="text-display-lg">{t("T-138")}</h1>
        {!activeOption && isActive ? (
          <p className="max-w-prose text-tinta-secundaria">{t("T-874")}</p>
        ) : null}
        {single(search.enviada) === "1" ? <RequestResult message={t("T-140")} /> : null}
        {single(search.retirada) === "1" ? <RequestResult message={t("T-879")} /> : null}
        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-oe-orange bg-fondo-suave px-4 py-3 font-semibold"
          >
            {error}
          </p>
        ) : null}
      </header>

      {!isActive ? (
        <Vacio texto={t("T-892")} />
      ) : activeOption ? (
        <RequestForm
          key={activeOption.kind}
          kind={activeOption.kind}
          title={activeOption.title}
          explanation={activeOption.explanation}
          committees={{
            current: mine.committees.map((row) => ({
              id: row.committeeId,
              name: row.committeeName,
            })),
            other: committees
              .filter((committee) => !mineIds.has(committee.id))
              .map((committee) => ({ id: committee.id, name: committee.name })),
          }}
          excuse={{ occasions: occasionOptions, initialOccasionId, causes: causeOptions }}
          policyReady={policy.ready}
          policyNotice={policy.ready ? null : <PrivacyPolicyNotice />}
          pendingNotice={
            pending.has(activeOption.kind) ? t("T-891", { tipo: activeOption.label }) : null
          }
          closeHref={href()}
          successHref={href({ enviada: "1" }, "solicitudes")}
        />
      ) : (
        <RequestMenu options={options} pending={pending} href={href} />
      )}

      <section id="solicitudes" aria-labelledby="mis-solicitudes" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mis-solicitudes" className="text-2xl">
            {t("T-877")}
          </h2>
          <p className="text-sm text-tinta-suave">{t("T-1597", { n: requests.length })}</p>
        </div>
        {requests.length === 0 ? (
          <Vacio texto={t("T-875")} />
        ) : (
          <ul className="flex list-none flex-col gap-3 p-0">
            {requests.map((row) => (
              <RequestCard
                key={row.id}
                request={row}
                withdrawnHref={href({ retirada: "1" }, "solicitudes")}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
