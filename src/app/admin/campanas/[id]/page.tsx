import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { estimateAudience, getCampaign, getCampaignBacklog, listRecipients } from "@/modules/comms";
import { hasRecentStepUp, requireAdminActor } from "@/modules/identity";
import { requireConfig } from "@/modules/system";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { DoneNotice } from "@/shared/ui/Notice";
import { AudienceSection } from "./_ui/AudienceSection";
import { BacklogNote, CampaignSummary } from "./_ui/CampaignSummary";
import { RecipientsSection } from "./_ui/RecipientsSection";
import { cancelAction } from "./actions";

// Detalle de una campaña (ADR-038): a quiénes les llega, programar o enviar ahora con step-up,
// cancelar, progreso y destinatarios.

const ID = /^[a-z0-9]{10,40}$/;

function savedNotice(saved: string, scheduledAt: Date | null): string | null {
  if (saved === "programada" && scheduledAt) {
    return t("T-1139", { fecha: formatDateTime(scheduledAt) });
  }
  if (saved === "enviando") {
    return t("T-1140");
  }
  return saved === "cancelada" ? t("T-1141") : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/campanas/[id]">): Promise<Metadata> {
  const { id } = await params;
  const campaign = ID.test(id) ? await getCampaign(id) : null;
  return { title: campaign?.name ?? t("T-1123") };
}

export default async function Page({ params, searchParams }: PageProps<"/admin/campanas/[id]">) {
  const { id } = await params;
  const base = `/admin/campanas/${id}`;
  const actor = await requireAdminActor(base);
  const campaign = ID.test(id) ? await getCampaign(id) : null;
  if (!campaign) {
    notFound();
  }
  const search = await searchParams;
  const confirming = single(search.accion) === "enviar";
  const error = single(search.error);
  const testedTo = single(search.prueba);
  const testRejectedBy = single(search.pruebaRechazada);
  const editable = campaign.status === "DRAFT" || campaign.status === "SCHEDULED";
  if (confirming && editable && !hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(`${base}?accion=enviar`)}`);
  }
  const [estimate, recipients, perMinute, backlog] = await Promise.all([
    editable ? estimateAudience(campaign.segmentId) : null,
    editable ? null : listRecipients(id),
    requireConfig("campaigns.perMinute"),
    campaign.status === "SENDING" ? getCampaignBacklog(id) : null,
  ]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <CampaignSummary campaign={campaign} perMinute={perMinute} />
        {backlog && backlog.pending > 0 ? <BacklogNote backlog={backlog} /> : null}
        <DoneNotice>{savedNotice(single(search.guardado), campaign.scheduledAt)}</DoneNotice>
        <DoneNotice look="small">{testedTo ? t("T-1121", { correo: testedTo }) : null}</DoneNotice>
        {testRejectedBy ? (
          <p role="alert" className="text-sm font-semibold text-titulo">
            {t("T-3250", { correo: testRejectedBy })}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="inline-block self-start rounded-lg bg-oe-orange px-2 py-1 text-sm text-oe-navy"
          >
            {error === "fecha" ? t("T-857") : error}
          </p>
        ) : null}
      </header>

      {estimate ? (
        <AudienceSection campaign={campaign} estimate={estimate} confirming={confirming} />
      ) : null}

      {campaign.status === "SCHEDULED" || campaign.status === "SENDING" ? (
        <ActionForm action={cancelAction} className="self-start">
          <AdminFormBody>
            <input type="hidden" name="campaignId" value={campaign.id} />
            <AdminSubmitButton type="submit" className="boton-secundario">
              {t("T-1132")}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      ) : null}

      {recipients ? <RecipientsSection campaignId={id} recipients={recipients} /> : null}
    </div>
  );
}
