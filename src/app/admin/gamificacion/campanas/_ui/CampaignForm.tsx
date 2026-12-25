import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { defaultWindow } from "../../_ui/default-window";
import { createCampaignAction } from "../actions";

type Target = { id: string; title: string };

/** Alta de campañas: una por cada reto u ocasión marcados, en la misma ventana. */
export function CampaignForm({
  termId,
  challenges,
  occasions,
}: {
  termId: string;
  challenges: readonly (Target & { basePoints: number })[];
  occasions: readonly (Target & { startsAt: Date; points: number })[];
}) {
  const [name, percent, , starts, ends] = tList("T-2533");
  const [challengesLabel, occasionsLabel] = tList("T-2535");
  const [create] = tList("T-2537");
  const percents = tList("T-2534");
  const { opensAt, closesAt } = defaultWindow();
  return (
    <section className="flex max-w-2xl flex-col gap-4" aria-labelledby="campana-nueva">
      <h2 id="campana-nueva" className="text-display-md">
        {create}
      </h2>
      <p className="text-sm text-tinta-suave">{t("T-2536")}</p>
      <ActionForm action={createCampaignAction} className="flex flex-col gap-5">
        <AdminFormBody>
          <input type="hidden" name="termId" value={termId} />
          <label className="flex flex-col gap-1">
            <span className="eyebrow text-xs">{name}</span>
            <input name="name" required maxLength={120} className={inputClass} />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="eyebrow text-xs">{percent}</legend>
            <div className="flex flex-wrap gap-3">
              {[25, 50, 100].map((value, index) => (
                <label key={value} className="flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="radio"
                    name="percent"
                    value={value}
                    required
                    defaultChecked={value === 50}
                  />
                  {percents[index] ?? `+${value} %`}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="eyebrow text-xs">{challengesLabel}</legend>
            {challenges.length === 0 ? (
              <p className="text-sm text-tinta-suave">—</p>
            ) : (
              challenges.map((row) => (
                <label key={row.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="challengeIds" value={row.id} />
                  <span>
                    {row.title} · {t("T-2413", { n: row.basePoints })}
                  </span>
                </label>
              ))
            )}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="eyebrow text-xs">{occasionsLabel}</legend>
            {occasions.length === 0 ? (
              <p className="text-sm text-tinta-suave">—</p>
            ) : (
              occasions.map((row) => (
                <label key={row.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="occasionIds" value={row.id} />
                  <span>
                    {row.title} · {formatDateTime(row.startsAt)} · {t("T-2413", { n: row.points })}
                  </span>
                </label>
              ))
            )}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="eyebrow text-xs">{starts}</span>
              <input
                name="startsAt"
                type="datetime-local"
                required
                defaultValue={opensAt}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="eyebrow text-xs">{ends}</span>
              <input
                name="endsAt"
                type="datetime-local"
                required
                defaultValue={closesAt}
                className={inputClass}
              />
            </label>
          </div>
          <div className="flex items-center gap-3">
            <AdminSubmitButton type="submit" className="boton-primario">
              {create}
            </AdminSubmitButton>
          </div>
        </AdminFormBody>
      </ActionForm>
    </section>
  );
}
