import { createId } from "@paralleldrive/cuid2";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { single, withQuery } from "@/app/_lib/search";
import { ContractDetails } from "@/app/admin/_kit/ContractDetails";
import { ContractForm } from "@/app/admin/comites/[slug]/_ui/ContractForm";
import { getMacroeventEdition } from "@/modules/events";
import {
  CONTRACT_FILE_MAX_BYTES,
  CONTRACT_FILE_SLOTS,
  contractStatusLabel,
  listContracts,
} from "@/modules/finance";
import { requireActor } from "@/modules/identity";
import { reviewId } from "@/shared/adapters/review-file";
import { t, tLabels, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";
import { buttonClass } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { submitEditionContractAction } from "./actions";

export const metadata: Metadata = { title: t("T-5970") };
const tones = { PENDING: "aviso", APPROVED: "exito", REJECTED: "error" } as const;

export default async function EditionContractsPage({
  params,
  searchParams,
}: PageProps<"/app/macroeventos/[editionId]/contratos">) {
  const { editionId } = await params;
  if (!reviewId.safeParse(editionId).success) notFound();
  const path = `/app/macroeventos/${editionId}/contratos`;
  const actor = await requireActor(path);
  const contracts = await listContracts({ editionId, personId: actor.personId }).catch(
    (error: unknown) => {
      if (error instanceof DomainError) notFound();
      throw error;
    },
  );
  const edition = await getMacroeventEdition(editionId);
  if (!edition) notFound();
  const query = await searchParams;
  const saved = single(query.guardado) === "contrato";
  const opened = !contracts.length || single(query.nueva) === "1";
  const labels = tLabels("T-5172", CONTRACT_FILE_SLOTS);
  return (
    <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <Link
        href="/app/macroeventos"
        className={buttonClass({ variant: "enlace", className: "self-start" })}
      >
        {t("T-5976")}
      </Link>
      <ScreenHeader
        title={t("T-5970")}
        description={`${edition.eventName} · ${edition.name}`}
        actions={
          !opened && (
            <Link href={withQuery(path, { nueva: "1" })} className={buttonClass({})}>
              {t("T-5971")}
            </Link>
          )
        }
      />
      {saved && <Banner tone="exito" title={tList("T-5175")[2]} />}
      <p className="max-w-prose text-secundario text-tinta-secundaria">{t("T-5972")}</p>
      <div
        className={
          opened && contracts.length
            ? "grid items-start gap-5 lg:grid-cols-2"
            : "grid max-w-3xl gap-5"
        }
      >
        {opened && (
          <section
            aria-labelledby="solicitar-firma"
            className="grid min-w-0 gap-3 rounded-tarjeta bg-superficie p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="solicitar-firma">{t("T-5971")}</h2>
              {!!contracts.length && (
                <Link href={path} className={buttonClass({ variant: "enlace" })}>
                  {t("T-254")}
                </Link>
              )}
            </div>
            <p className="text-tinta-secundaria">{t("T-5973")}</p>
            <ContractForm
              key={editionId}
              id={createId()}
              maxBytes={CONTRACT_FILE_MAX_BYTES}
              uploadPath={`/api/contratos/ediciones/${editionId}/subidas`}
              successPath={`${path}?guardado=contrato`}
              submitAction={submitEditionContractAction.bind(null, editionId)}
              slots={CONTRACT_FILE_SLOTS.map((slot) => ({ slot, label: labels[slot] }))}
              fields={tList("T-5171")}
              invalid={t("T-5973")}
              progress={tList("T-5177")}
              pdfOnly
            />
          </section>
        )}
        <section aria-labelledby="contratos-edicion" className="grid min-w-0 gap-3">
          <h2 id="contratos-edicion">{t("T-5974")}</h2>
          {!contracts.length && <p>{t("T-5975")}</p>}
          {contracts.map((row) => (
            <details
              className="rounded-tarjeta border border-linea-tenue bg-superficie p-4"
              key={row.id}
            >
              <summary className="cursor-pointer font-semibold">
                {row.title}{" "}
                <Badge tone={tones[row.status]}>{contractStatusLabel(row.status)}</Badge>
              </summary>
              <ContractDetails row={row} />
              {row.status === "REJECTED" && <p className="mt-2 text-sm">{t("T-5978")}</p>}
            </details>
          ))}
        </section>
      </div>
    </div>
  );
}
