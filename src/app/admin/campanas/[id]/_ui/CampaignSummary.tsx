import type { ReactNode } from "react";
import type { CampaignHold, getCampaign, getCampaignBacklog } from "@/modules/comms";
import { campaignStatusLabel, quotaProviderLabel, quotaReasonLabel } from "@/modules/comms/admin";
import { BarraTitulo, Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

export type Campaign = NonNullable<Awaited<ReturnType<typeof getCampaign>>>;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="eyebrow text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Nombre, estado y ficha de la campaña, con la velocidad de envío. */
export function CampaignSummary({
  campaign,
  perMinute,
}: {
  campaign: Campaign;
  perMinute: number;
}) {
  const [, template, segment, , scheduled, sent] = tList("T-1125");
  return (
    <>
      <p className="eyebrow">
        <Link href="/admin/campanas">{t("T-1123")}</Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <BarraTitulo nivel="h1" color="azul" className="self-start">
          {campaign.name}
        </BarraTitulo>
        <Insignia fondo={campaign.status === "SENT" ? "azul" : "amarillo"}>
          {campaignStatusLabel(campaign.status)}
        </Insignia>
      </div>
      <p className="max-w-prose text-sm text-tinta-suave">
        {t("T-1124", { n: perMinute })}{" "}
        <Link href="/admin/campanas/cupo" className="underline">
          {t("T-3224")}
        </Link>
      </p>
      <dl className="grid gap-4 rounded-xl border border-borde bg-fondo p-4 sm:grid-cols-2">
        <Fact label={template}>
          <Link href={`/admin/plantillas/${campaign.templateId}`}>{campaign.templateName}</Link>
        </Fact>
        <Fact label={segment}>{campaign.segmentName}</Fact>
        {campaign.scheduledAt ? (
          <Fact label={scheduled}>{formatDateTime(campaign.scheduledAt)}</Fact>
        ) : null}
        {campaign.status !== "DRAFT" ? (
          <Fact label={sent}>
            {t("T-1133", {
              enviados: campaign.sentCount,
              total: campaign.totalCount,
              fallidos: campaign.failedCount,
              omitidos: campaign.skippedCount,
            })}
          </Fact>
        ) : null}
      </dl>
    </>
  );
}

/** Qué detiene lo pendiente (ADR-116), o cuánto sale hoy si solo cabe una parte (ADR-120). */
function holdText(hold: CampaignHold | null): string {
  if (!hold) {
    return t("T-3223");
  }
  if (hold.by === "CUT") {
    return t("T-3220", {
      proveedor: quotaProviderLabel(hold.provider),
      causa: quotaReasonLabel(hold.reason),
      fecha: formatDateTime(hold.until),
    });
  }
  if (hold.by === "PARTIAL") {
    return t("T-3257", {
      hoy: hold.fits,
      resto: hold.waiting,
      fecha: formatDateTime(hold.until),
    });
  }
  return hold.by === "ROOM" ? t("T-3221", { fecha: formatDateTime(hold.until) }) : t("T-3222");
}

/** Cuántos faltan de una campaña en curso y qué los detiene. */
export function BacklogNote({
  backlog,
}: {
  backlog: Awaited<ReturnType<typeof getCampaignBacklog>>;
}) {
  return (
    <div className="flex max-w-prose flex-col gap-1 rounded-xl border border-borde bg-fondo-suave p-4 text-sm">
      <p className="font-semibold text-titulo">{t("T-3219", { n: backlog.pending })}</p>
      <p>{holdText(backlog.hold)}</p>
    </div>
  );
}
