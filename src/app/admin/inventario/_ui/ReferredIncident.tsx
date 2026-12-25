import type { getIncidentForReview } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { buttonClass } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { Surface } from "@/shared/ui/Surface";

export function ReferredIncident({
  incident,
}: {
  incident: NonNullable<Awaited<ReturnType<typeof getIncidentForReview>>>;
}) {
  return (
    <div className="flex flex-col gap-5">
      <ScreenHeader title={t("T-4352")} />
      <Surface as="article" className="flex max-w-2xl flex-col gap-3 p-5">
        <h2 className="titulo-seccion">
          {incident.personName} · {incident.scopeLabel}
        </h2>
        <p>{incident.note}</p>
        <h3 className="font-semibold">{t("T-4353")}</h3>
        <p>{incident.management}</p>
        <p className="text-sm text-tinta-secundaria">{t("T-4402")}</p>
        <Link
          className={buttonClass({ area: "operacion", className: "self-start" })}
          href={`/admin/personas/${encodeURIComponent(incident.personId)}?pestana=membresia`}
        >
          {t("T-4356")}
        </Link>
      </Surface>
    </div>
  );
}
