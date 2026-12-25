import { SelectField, TextField } from "@/app/admin/_kit/fields";
import { type getMacroeventGovernance, MACROEVENT_ORIGINS } from "@/modules/people";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { optionsOf } from "@/shared/admin-kit/options";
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
      <GovernanceForm
        target={target}
        operation="election"
        submit={t("T-4829")}
        hidden={{ appointmentId: row.id }}
        className="mt-4"
      >
        <SelectField
          id={`origin-${row.id}`}
          label={t("T-4854")}
          name="origin"
          defaultValue={row.origin ?? ""}
          required
          blank="—"
          options={optionsOf(MACROEVENT_ORIGINS, origins)}
        />
        <LongText
          id={`minutes-${row.id}`}
          name="minutes"
          label={t("T-4818")}
          min={5}
          defaultValue={row.evidence?.minutes}
        />
        <AdminCheckbox
          id={`requirements-${row.id}`}
          name="requirementsChecked"
          label={t("T-4819")}
        />
        <AdminCheckbox
          id={`late-${row.id}`}
          name="lateCandidacy"
          label={t("T-4820")}
          defaultChecked={row.evidence?.lateCandidacy ?? false}
        />
        <TextField
          id={`permission-${row.id}`}
          label={t("T-4821")}
          name="qualifiedPermission"
          maxLength={2000}
          defaultValue={row.evidence?.qualifiedPermission}
        />
        <SelectField
          id={`experience-${row.id}`}
          label={t("T-4850")}
          name="experience"
          required
          defaultValue={row.evidence?.experience ?? ""}
          blank="—"
          options={[
            { value: "VERIFIED", label: t("T-4822") },
            { value: "THIRD_ROUND", label: t("T-4823") },
            { value: "NOT_APPLICABLE", label: t("T-4824") },
          ]}
        />
        {target.slug === "inventiva" && row.roleCode === "GENERAL" ? (
          <AdminCheckbox
            id={`faculty-${row.id}`}
            name="generalFacultyChecked"
            label={t("T-4825")}
          />
        ) : null}
        {target.slug === "enfemenino" &&
        ["GENERAL", "MERCADEO", "AGENDA_ACADEMICA"].includes(row.roleCode) ? (
          <>
            <AdminCheckbox
              id={`composition-${row.id}`}
              name="compositionChecked"
              label={t("T-4826")}
            />
            <p className="text-sm text-tinta-suave">{t("T-4852")}</p>
          </>
        ) : null}
        <AdminCheckbox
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
