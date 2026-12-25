import { type getMacroeventGovernance, MACROEVENT_ORIGINS } from "@/modules/people";
import { Campo, Casilla, inputClass } from "@/shared/admin-kit/AdminFields";
import { t, tLabels } from "@/shared/copy";
import { GovernanceForm, type GovernanceTarget, LongText } from "./GovernanceForm";
import { type Roles, roleLabel } from "./role-label";

type BoardRow = Awaited<ReturnType<typeof getMacroeventGovernance>>["board"][number];

/** Cómo llegó un cargo a la mesa y la evidencia de su elección. */
export function ElectionRecord({
  target,
  row,
  roles,
}: {
  target: GovernanceTarget;
  row: BoardRow;
  roles: Roles;
}) {
  const origins = tLabels("T-4811", MACROEVENT_ORIGINS);
  return (
    <details className="rounded-xl border border-borde p-4">
      <summary className="cursor-pointer font-semibold">
        {roleLabel(roles, row.roleCode)} · {row.fullName} · {row.editionName} ·{" "}
        {row.origin ? origins[row.origin] : t("T-4853")}
      </summary>
      <GovernanceForm target={target} operation="election" submit={t("T-4829")} className="mt-4">
        <input type="hidden" name="appointmentId" value={row.id} />
        <Campo id={`origin-${row.id}`} label={t("T-4854")}>
          <select
            id={`origin-${row.id}`}
            name="origin"
            className={inputClass}
            defaultValue={row.origin ?? ""}
            required
          >
            <option value="">—</option>
            {MACROEVENT_ORIGINS.map((origin) => (
              <option key={origin} value={origin}>
                {origins[origin]}
              </option>
            ))}
          </select>
        </Campo>
        <LongText
          id={`minutes-${row.id}`}
          name="minutes"
          label={t("T-4818")}
          min={5}
          defaultValue={row.evidence?.minutes}
        />
        <Casilla id={`requirements-${row.id}`} name="requirementsChecked" label={t("T-4819")} />
        <Casilla
          id={`late-${row.id}`}
          name="lateCandidacy"
          label={t("T-4820")}
          defaultChecked={row.evidence?.lateCandidacy ?? false}
        />
        <Campo id={`permission-${row.id}`} label={t("T-4821")}>
          <input
            id={`permission-${row.id}`}
            name="qualifiedPermission"
            className={inputClass}
            maxLength={2000}
            defaultValue={row.evidence?.qualifiedPermission}
          />
        </Campo>
        <Campo id={`experience-${row.id}`} label={t("T-4850")}>
          <select
            id={`experience-${row.id}`}
            name="experience"
            className={inputClass}
            required
            defaultValue={row.evidence?.experience ?? ""}
          >
            <option value="">—</option>
            <option value="VERIFIED">{t("T-4822")}</option>
            <option value="THIRD_ROUND">{t("T-4823")}</option>
            <option value="NOT_APPLICABLE">{t("T-4824")}</option>
          </select>
        </Campo>
        {target.slug === "inventiva" && row.roleCode === "GENERAL" ? (
          <Casilla id={`faculty-${row.id}`} name="generalFacultyChecked" label={t("T-4825")} />
        ) : null}
        {target.slug === "enfemenino" &&
        ["GENERAL", "MERCADEO", "AGENDA_ACADEMICA"].includes(row.roleCode) ? (
          <>
            <Casilla id={`composition-${row.id}`} name="compositionChecked" label={t("T-4826")} />
            <p className="text-sm text-tinta-suave">{t("T-4852")}</p>
          </>
        ) : null}
        <Casilla
          id={`extraordinary-${row.id}`}
          name="extraordinary"
          label={t("T-4827")}
          defaultChecked={row.evidence?.extraordinary ?? false}
        />
        <LongText
          id={`plan-${row.id}`}
          name="workPlan"
          label={t("T-4828")}
          defaultValue={row.evidence?.workPlan}
        />
      </GovernanceForm>
    </details>
  );
}
