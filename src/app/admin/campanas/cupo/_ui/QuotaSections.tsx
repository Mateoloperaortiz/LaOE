import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { getCampaignQuotaStatus } from "@/modules/comms";
import { quotaProviderLabel, quotaReasonLabel } from "@/modules/comms/admin";
import { inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { CampaignCard } from "../../_ui/CampaignCard";
import { liftCutAction, resetReserveAction, saveReserveAction } from "../actions";

type QuotaStatus = Awaited<ReturnType<typeof getCampaignQuotaStatus>>;

/** El margen que se guarda para lo transaccional. */
export function ReserveSection({ status }: { status: QuotaStatus }) {
  const [fieldLabel, submitLabel] = tList("T-3232");
  return (
    <CampaignCard id="cupo-margen" title={tList("T-3228")[1]} color="naranja">
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-3233")}</p>
      <RecordForm action={saveReserveAction} className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="reserve" className="eyebrow text-xs">
            {fieldLabel}
          </label>
          <input
            id="reserve"
            name="reserve"
            type="number"
            inputMode="numeric"
            min={0}
            max={999999}
            step={1}
            required
            defaultValue={status.reserveSetting ?? status.daily?.reserve ?? ""}
            className={inputClass}
          />
        </div>
        <AdminSubmitButton type="submit" className="boton-secundario">
          {submitLabel}
        </AdminSubmitButton>
      </RecordForm>
      {status.reserveSetting !== null ? (
        <RecordForm action={resetReserveAction} className="self-start">
          <AdminSubmitButton type="submit" className="boton-secundario">
            {t("T-3242")}
          </AdminSubmitButton>
        </RecordForm>
      ) : null}
    </CampaignCard>
  );
}

export function CutSection({ cut }: { cut: QuotaStatus["cut"] }) {
  return (
    <CampaignCard id="cupo-corte" title={tList("T-3228")[2]} color="azul">
      {cut ? (
        <>
          <p className="max-w-prose font-semibold">
            {t("T-3237", {
              proveedor: quotaProviderLabel(cut.provider),
              causa: quotaReasonLabel(cut.reason),
              desde: formatDateTime(cut.at),
              hasta: formatDateTime(cut.until),
            })}
          </p>
          <p className="max-w-prose text-sm text-tinta-suave">{t("T-3239")}</p>
          <RecordForm action={liftCutAction} className="self-start">
            <AdminSubmitButton type="submit" className="boton-calido">
              {t("T-3238")}
            </AdminSubmitButton>
          </RecordForm>
        </>
      ) : (
        <p className="text-tinta-suave">{t("T-3236")}</p>
      )}
    </CampaignCard>
  );
}
