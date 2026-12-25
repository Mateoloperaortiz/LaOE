import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import {
  isVoluntaryOccasion,
  listCampaignsAdmin,
  listChallengesAdmin,
  listOccasionsForTerm,
} from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { CampaignForm } from "./_ui/CampaignForm";
import { cancelCampaignAction } from "./actions";

// Campañas de puntos (ADR-067): GH crea una campaña por objetivo elegido sobre una ventana en hora
// de Bogotá; la lista muestra el estado derivado de la ventana y permite cancelar.

export const metadata: Metadata = { title: t("T-2532") };

const STATE_INDEX = { SCHEDULED: 1, ACTIVE: 2, ENDED: 3, CANCELLED: 4 } as const;

export default async function CampanasPage({
  searchParams,
}: PageProps<"/admin/gamificacion/campanas">) {
  await requireAdminActor("/admin/gamificacion/campanas");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-2532")} />;
  const [campaigns, challenges, occasions] = await Promise.all([
    listCampaignsAdmin(term.id),
    listChallengesAdmin({ termId: term.id, page: 1, pageSize: 200 }),
    listOccasionsForTerm(term.id, ["DRAFT", "OPEN", "CLOSED"]),
  ]);
  const columns = tList("T-2533");
  const [, cancel] = tList("T-2537");
  const stateLabels = tList("T-2511");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-2532")}</h1>
          <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <TermFilter
          action="/admin/gamificacion/campanas"
          label={tList("T-2565")[0]}
          term={term}
          terms={terms}
        />
      </header>

      {campaigns.length === 0 ? (
        <p className="text-tinta-suave">{t("T-2538")}</p>
      ) : (
        <section
          aria-label={t("T-2532")}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: región desplazable que debe poder recorrerse con teclado
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-titulo"
        >
          <table className="w-full min-w-[42rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-borde text-left">
                {columns.map((column) => (
                  <th key={column} className="py-2 pr-4">
                    {column}
                  </th>
                ))}
                <th className="py-2 pr-4">{tList("T-2518")[1]}</th>
                <th className="py-2" aria-label={cancel} />
              </tr>
            </thead>
            <tbody>
              {campaigns.map((campaign) => (
                <tr key={campaign.id} className="border-b border-borde align-top">
                  <td className="py-2 pr-4 font-semibold">{campaign.name}</td>
                  <td className="py-2 pr-4">+{campaign.percent} %</td>
                  <td className="py-2 pr-4">{campaign.targetTitle}</td>
                  <td className="py-2 pr-4">{formatDateTime(campaign.startsAt)}</td>
                  <td className="py-2 pr-4">{formatDateTime(campaign.endsAt)}</td>
                  <td className="py-2 pr-4">{stateLabels[STATE_INDEX[campaign.state]]}</td>
                  <td className="py-2">
                    {campaign.state === "ACTIVE" || campaign.state === "SCHEDULED" ? (
                      <ActionForm action={cancelCampaignAction}>
                        <input type="hidden" name="id" value={campaign.id} />
                        <input type="hidden" name="termId" value={term.id} />
                        <AdminSubmitButton
                          type="submit"
                          className="boton-secundario min-h-8 px-3 py-1 text-sm"
                        >
                          {cancel}
                        </AdminSubmitButton>
                      </ActionForm>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <CampaignForm
        termId={term.id}
        challenges={challenges.rows.filter((row) => row.status !== "CANCELLED")}
        occasions={occasions.filter((row) => isVoluntaryOccasion(row) && row.points > 0)}
      />
    </div>
  );
}
