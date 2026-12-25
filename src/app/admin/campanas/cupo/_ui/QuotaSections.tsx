import type { getCampaignQuotaStatus } from "@/modules/comms";
import { quotaProviderLabel, quotaReasonLabel } from "@/modules/comms/admin";
import { inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { CampaignCard } from "../../_ui/CampaignCard";
import { liftCutAction, resetReserveAction, saveReserveAction } from "../actions";

type QuotaStatus = Awaited<ReturnType<typeof getCampaignQuotaStatus>>;

/** El margen que se guarda para lo transaccional. */
export function ReserveSection({ status }: { status: QuotaStatus }) {
  const [fieldLabel, submitLabel] = tList("T-3232");
  return (
    <CampaignCard id="cupo-margen" title={tList("T-3228")[1]} color="naranja">
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-3233")}</p>
      <ActionForm action={saveReserveAction} className="flex flex-wrap items-end gap-3">
        <AdminFormBody>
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
        </AdminFormBody>
      </ActionForm>
      {status.reserveSetting !== null ? (
        <ActionForm action={resetReserveAction} className="self-start">
          <AdminFormBody>
            <AdminSubmitButton type="submit" className="boton-secundario">
              {t("T-3242")}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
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
          <ActionForm action={liftCutAction} className="self-start">
            <AdminFormBody>
              <AdminSubmitButton type="submit" className="boton-calido">
                {t("T-3238")}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        </>
      ) : (
        <p className="text-tinta-suave">{t("T-3236")}</p>
      )}
    </CampaignCard>
  );
}
