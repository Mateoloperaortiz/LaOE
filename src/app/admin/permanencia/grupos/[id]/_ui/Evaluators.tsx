import type { getGroupDetail } from "@/modules/permanence";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { setEvaluatorsAction } from "../actions";

type Evaluators = NonNullable<Awaited<ReturnType<typeof getGroupDetail>>>["evaluators"];

/** Quién evalúa el grupo; solo ADMIN lo cambia. */
export function EvaluatorsSection({
  groupId,
  evaluators,
  editable,
}: {
  groupId: string;
  evaluators: Evaluators;
  editable: boolean;
}) {
  return (
    <section aria-labelledby="evaluadores" className="flex flex-col gap-3">
      <h2 id="evaluadores" className="text-display-md">
        {tList("T-747")[1]}
      </h2>
      {evaluators.length === 0 ? (
        <p className="font-semibold text-titulo">{t("T-759")}</p>
      ) : (
        <ul className="flex list-none flex-wrap gap-2 p-0">
          {evaluators.map((evaluator) => (
            <li key={evaluator.personId}>
              <Insignia fondo="amarillo">{evaluator.name}</Insignia>
            </li>
          ))}
        </ul>
      )}
      {editable ? (
        <ActionForm action={setEvaluatorsAction} className="flex flex-col gap-2">
          <AdminFormBody>
            <input type="hidden" name="groupId" value={groupId} />
            <label htmlFor="emails" className="eyebrow text-xs">
              {t("T-847")}
            </label>
            <textarea id="emails" name="emails" rows={3} className={inputClass} />
            <AdminSubmitButton type="submit" className="boton-secundario self-start">
              {tList("T-748")[2]}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      ) : null}
    </section>
  );
}
