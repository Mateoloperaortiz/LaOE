import { COMMITTEE_SANCTION_KINDS, type RosterMember, SANCTION_KINDS } from "@/modules/people";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { recordCommitteeSanctionAction } from "../actions";

const fieldClass = "flex flex-col gap-1 text-sm";

/** Anotar una falta a un miembro del comité, que queda por avalar (ADR-196). */
export function RecordFault({ slug, members }: { slug: string; members: RosterMember[] }) {
  const [kindField, causeField, referenceField, dateField, , , memberField] = tList("T-2230");
  const kindLabels = tLabels("T-2229", SANCTION_KINDS);
  return (
    <section aria-labelledby="registrar-falta" className="flex flex-col gap-3">
      <h2 id="registrar-falta" className="text-display-md">
        {t("T-2242")}
      </h2>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2231")}</p>
      <ActionForm action={recordCommitteeSanctionAction} className="flex flex-col gap-3">
        <AdminFormBody>
          <input type="hidden" name="slug" value={slug} />
          <div className="grid gap-3 md:grid-cols-2">
            <label className={fieldClass} htmlFor="falta-persona">
              {memberField}
              <select id="falta-persona" name="personId" required className={inputClass}>
                <option value="">—</option>
                {members.map((member) => (
                  <option key={member.personId} value={member.personId}>
                    {member.fullName}
                  </option>
                ))}
              </select>
            </label>
            <label className={fieldClass} htmlFor="falta-tipo">
              {kindField}
              <select id="falta-tipo" name="kind" required className={inputClass}>
                {COMMITTEE_SANCTION_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kindLabels[kind] ?? kind}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${fieldClass} md:col-span-2`} htmlFor="falta-causal">
              {causeField}
              <textarea id="falta-causal" name="cause" required rows={3} className={inputClass} />
            </label>
            <label className={fieldClass} htmlFor="falta-referencia">
              {referenceField}
              <input id="falta-referencia" name="reference" type="text" className={inputClass} />
            </label>
            <label className={fieldClass} htmlFor="falta-fecha">
              {dateField}
              <input
                id="falta-fecha"
                name="occurredOn"
                type="date"
                required
                defaultValue={todayKey()}
                className={inputClass}
              />
            </label>
          </div>
          <AdminSubmitButton type="submit" className="boton-secundario self-start">
            {tList("T-2232")[0]}
          </AdminSubmitButton>
        </AdminFormBody>
      </ActionForm>
    </section>
  );
}
