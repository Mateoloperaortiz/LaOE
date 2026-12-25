import { withQuery } from "@/app/_lib/search";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { CompanionAssignments } from "@/modules/finance";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { QUOTES_PATH } from "./access";
import { assignCompanionAction } from "./actions";

export function Companions({ assignments }: { assignments: CompanionAssignments }) {
  const [label, none, save] = tList("T-5694");
  return (
    <section className="grid min-w-0 gap-4">
      <h2>{t("T-5709", { semestre: assignments.term })}</h2>
      {!assignments.companions.length ? <p>{t("T-5703")}</p> : null}
      <div className="divide-y divide-borde">
        {assignments.committees.map((c) => (
          <RecordForm
            key={c.id}
            action={assignCompanionAction}
            hidden={{ committeeId: c.id, back: withQuery(QUOTES_PATH, { vista: "caf" }) }}
            className="grid min-w-0 items-center gap-3 py-4 lg:grid-cols-[1fr_1fr_auto]"
          >
            <label className="font-semibold" htmlFor={`caf-${c.id}`}>
              {c.name}
              <span className="sr-only"> · {label}</span>
            </label>
            <select
              name="personId"
              id={`caf-${c.id}`}
              defaultValue={c.companionId}
              className={adminFieldClass}
            >
              <option value="">{none}</option>
              {assignments.companions.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.fullName}
                </option>
              ))}
            </select>
            <AdminSubmitButton className="boton-secundario" aria-label={`${save} · ${c.name}`}>
              {save}
            </AdminSubmitButton>
          </RecordForm>
        ))}
      </div>
    </section>
  );
}
