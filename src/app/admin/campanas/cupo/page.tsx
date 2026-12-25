import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { getCampaignQuotaStatus } from "@/modules/comms";
import { quotaProviderLabel } from "@/modules/comms/admin";
import { requireAdminActor } from "@/modules/identity";
import { BarraTitulo } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice } from "@/shared/ui/Notice";
import { CampaignCard } from "../_ui/CampaignCard";
import { CutSection, ReserveSection } from "./_ui/QuotaSections";

// El cupo de correo de las campañas (ADR-116), solo ADMIN. «Hoy» es el día del proveedor, que no es
// el de Colombia: la pantalla dice a qué hora vuelve a empezar (ADR-121).

const BASE = "/admin/campanas/cupo";

export const metadata: Metadata = { title: t("T-3224") };

function savedNotice(saved: string, reserve: number | null): string | null {
  switch (saved) {
    case "margen":
      return reserve === null ? null : t("T-3234", { n: reserve });
    case "margen-defecto":
      return t("T-3243");
    case "corte":
      return t("T-3240");
    case "sin-corte":
      return t("T-3241");
    default:
      return null;
  }
}

export default async function Page({ searchParams }: PageProps<"/admin/campanas/cupo">) {
  await requireAdminActor(BASE);
  const search = await searchParams;
  const status = await getCampaignQuotaStatus();
  const { daily } = status;
  const provider = quotaProviderLabel(status.provider);
  const [providerLabel, limitLabel, sentLabel, reserveLabel, roomLabel] = tList("T-3229");
  const facts: [string, string | number][] = [[providerLabel, provider]];
  if (daily) {
    facts.push(
      [limitLabel, daily.limit],
      [sentLabel, daily.sentToday],
      [
        reserveLabel,
        status.reserveSetting === null ? t("T-3231", { n: daily.reserve }) : daily.reserve,
      ],
      [roomLabel, daily.room],
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <p className="eyebrow">
          <Link href="/admin/campanas">{t("T-1123")}</Link>
        </p>
        <BarraTitulo nivel="h1" color="azul" className="self-start">
          {t("T-3224")}
        </BarraTitulo>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-3227")}</p>
        <DoneNotice>{savedNotice(single(search.guardado), status.reserveSetting)}</DoneNotice>
        {single(search.error) === "margen" ? (
          <p
            role="alert"
            className="inline-block self-start rounded-lg bg-oe-orange px-2 py-1 text-sm text-oe-navy"
          >
            {t("T-3235")}
          </p>
        ) : null}
      </header>

      <CampaignCard id="cupo-hoy" title={tList("T-3228")[0]} color="amarillo">
        <dl className="grid gap-4 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="eyebrow text-xs">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="max-w-prose text-sm text-tinta-suave">
          {daily
            ? t("T-3259", { proveedor: provider, fecha: formatDateTime(daily.resetsAt) })
            : t("T-3230", { proveedor: provider })}
        </p>
      </CampaignCard>
      <ReserveSection status={status} />
      <CutSection cut={status.cut} />
    </div>
  );
}
