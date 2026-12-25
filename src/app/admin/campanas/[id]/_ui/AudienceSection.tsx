import type { estimateAudience } from "@/modules/comms";
import { inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { BarraTitulo } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { utcToBogotaInput } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { scheduleAction, sendNowAction, sendTestFromCampaignAction } from "../actions";
import type { Campaign } from "./CampaignSummary";

function ScheduleForm({ campaign }: { campaign: Campaign }) {
  const [fieldLabel, submitLabel] = tList("T-1129");
  const inOneHour = new Date(Date.now() + 60 * 60_000);
  return (
    <ActionForm action={scheduleAction} className="flex flex-wrap items-end gap-3">
      <AdminFormBody>
        <input type="hidden" name="campaignId" value={campaign.id} />
        <div className="flex flex-col gap-1">
          <label htmlFor="scheduledAt" className="eyebrow text-xs">
            {fieldLabel}
          </label>
          <input
            id="scheduledAt"
            name="scheduledAt"
            type="datetime-local"
            required
            defaultValue={utcToBogotaInput(campaign.scheduledAt ?? inOneHour)}
            className={inputClass}
          />
        </div>
        <AdminSubmitButton type="submit" className="boton-secundario">
          {submitLabel}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

function ConfirmSend({ campaign, eligible }: { campaign: Campaign; eligible: number }) {
  return (
    <ActionForm
      action={sendNowAction}
      className="flex basis-full flex-col gap-3 rounded-lg border border-borde bg-fondo-suave p-4"
    >
      <AdminFormBody>
        <input type="hidden" name="campaignId" value={campaign.id} />
        <p className="max-w-prose">
          {t("T-1131", { plantilla: campaign.templateName, n: eligible })}
        </p>
        <div className="flex flex-wrap gap-3">
          <AdminSubmitButton type="submit" className="boton-calido" disabled={eligible === 0}>
            {t("T-1130")}
          </AdminSubmitButton>
          <Link href={`/admin/campanas/${campaign.id}`} className="boton-secundario">
            {t("T-254")}
          </Link>
        </div>
      </AdminFormBody>
    </ActionForm>
  );
}

/** A cuántos les llega una campaña que aún no sale, y cómo programarla, enviarla o probarla. */
export function AudienceSection({
  campaign,
  estimate,
  confirming,
}: {
  campaign: Campaign;
  estimate: Awaited<ReturnType<typeof estimateAudience>>;
  confirming: boolean;
}) {
  return (
    <section
      aria-labelledby="audiencia"
      className="flex flex-col gap-4 rounded-xl border border-borde bg-fondo p-4 sm:p-5"
    >
      <BarraTitulo color="amarillo" className="self-start">
        <span id="audiencia">{t("T-1176")}</span>
      </BarraTitulo>
      <p className="max-w-prose font-semibold">
        {t("T-1128", {
          n: estimate.eligible,
          m: estimate.segment,
          a: estimate.noEmail,
          b: estimate.optedOut,
          c: estimate.noConsent,
        })}
      </p>
      {estimate.eligible === 0 ? (
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-1138")}</p>
      ) : null}
      <div className="flex flex-wrap items-end gap-4 border-t border-borde pt-4">
        <ScheduleForm campaign={campaign} />
        {confirming ? (
          <ConfirmSend campaign={campaign} eligible={estimate.eligible} />
        ) : (
          <Link href={`/admin/campanas/${campaign.id}?accion=enviar`} className="boton-calido">
            {t("T-1130")}
          </Link>
        )}
        <ActionForm action={sendTestFromCampaignAction}>
          <AdminFormBody>
            <input type="hidden" name="campaignId" value={campaign.id} />
            <input type="hidden" name="templateId" value={campaign.templateId} />
            <AdminSubmitButton type="submit" className="boton-secundario">
              {t("T-1120")}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      </div>
    </section>
  );
}
