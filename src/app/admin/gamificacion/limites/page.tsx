import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { requireAdminActor } from "@/modules/identity";
import {
  CHALLENGE_MAX_BASE_POINTS,
  getGamificationLaunch,
  loadGamificationSettings,
} from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledField } from "@/shared/ui/LabeledField";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { saveLimitsAction } from "./actions";

// Límites y activación (ADR-067): topes diario/semanal, premios por defecto y la bandera
// `gamification.enabled`, todo en app_config con auditoría.

export const metadata: Metadata = { title: tList("T-2405")[5] };

export default async function LimitsPage({
  searchParams,
}: PageProps<"/admin/gamificacion/limites">) {
  await requireAdminActor("/admin/gamificacion/limites");
  const search = await searchParams;
  const [settings, launch] = await Promise.all([
    loadGamificationSettings(),
    getGamificationLaunch(),
  ]);
  const [daily, weekly, trivia, presential, evidence, passPercent] = tList("T-2551");
  const { caps, defaults } = settings;
  const maxPrize = CHALLENGE_MAX_BASE_POINTS;
  const fields = [
    { name: "daily", label: daily, min: 0, max: 1000, value: caps.daily },
    { name: "weekly", label: weekly, min: 0, max: 5000, value: caps.weekly },
    { name: "trivia", label: trivia, min: 0, max: maxPrize, value: defaults.trivia },
    { name: "presential", label: presential, min: 0, max: maxPrize, value: defaults.presential },
    { name: "evidence", label: evidence, min: 0, max: maxPrize, value: defaults.evidence },
    { name: "passPercent", label: passPercent, min: 1, max: 100, value: defaults.passPercent },
  ];

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-display-lg">{tList("T-2405")[5]}</h1>
        <p className="text-sm text-tinta-suave">{t("T-2553")}</p>
        <p className="text-sm text-tinta-suave">{t("T-3463")}</p>
        <p className="text-sm font-semibold">
          {launch.launchedAt
            ? t("T-3465", { fecha: formatDateTime(new Date(launch.launchedAt)) })
            : t("T-3464")}
        </p>
        <DoneNotice look="blue">{single(search.guardado) === "1" ? t("T-2554") : null}</DoneNotice>
        <ErrorNotice>{single(search.error)}</ErrorNotice>
      </header>

      <RecordForm action={saveLimitsAction} className="flex flex-col gap-5">
        {fields.map((field) => (
          <LabeledField key={field.name} label={field.label}>
            <input
              name={field.name}
              type="number"
              min={field.min}
              max={field.max}
              step={1}
              required
              defaultValue={field.value}
              className={inputClass}
            />
          </LabeledField>
        ))}
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="enabled" value="1" defaultChecked={settings.enabled} />
          {t("T-2552")}
        </label>
        <div className="flex items-center gap-3">
          <AdminSubmitButton type="submit" className="boton-primario">
            {t("T-253")}
          </AdminSubmitButton>
        </div>
      </RecordForm>
    </div>
  );
}
