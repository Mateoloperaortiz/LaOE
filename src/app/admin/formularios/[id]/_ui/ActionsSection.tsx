import type { listPipelineOptions } from "@/modules/crm";
import type { listEditionOptions } from "@/modules/events";
import type { FormView } from "@/modules/forms";
import type { listAllTags } from "@/modules/people";
import { Bloque, Campo, Casilla, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { saveActionsAction } from "../actions";

function OptionSelect({
  id,
  label,
  none,
  value,
  options,
}: {
  id: string;
  label: string;
  none: string;
  value: string | null | undefined;
  options: readonly { id: string; label: string }[];
}) {
  return (
    <Campo id={id} label={label}>
      <select id={id} name={id} defaultValue={value ?? ""} className={inputClass}>
        <option value="">{none}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </Campo>
  );
}

/** Qué hace la casa con cada respuesta (ADR-037). */
export function ActionsSection({
  view,
  pipelines,
  editions,
  tags,
}: {
  view: FormView;
  pipelines: Awaited<ReturnType<typeof listPipelineOptions>>;
  editions: Awaited<ReturnType<typeof listEditionOptions>>;
  tags: Awaited<ReturnType<typeof listAllTags>>;
}) {
  const [createPerson, enterPipeline, registerEdition, tagWith] = tList("T-930");
  const [noPipeline, noEdition] = tList("T-932");
  return (
    <section aria-labelledby="acciones" className="flex flex-col gap-4">
      <h2 id="acciones" className="text-display-md">
        {t("T-919")}
      </h2>
      <Bloque titulo={t("T-919")}>
        <ActionForm action={saveActionsAction} className="flex flex-col gap-4">
          <AdminFormBody>
            <input type="hidden" name="formId" value={view.id} />
            <Casilla
              id="createPerson"
              name="createPerson"
              label={createPerson}
              defaultChecked={view.parsedActions.createPerson}
            />
            <OptionSelect
              id="pipelineId"
              label={enterPipeline}
              none={noPipeline}
              value={view.parsedActions.pipelineId}
              options={pipelines.map((item) => ({ id: item.id, label: item.name }))}
            />
            <OptionSelect
              id="editionId"
              label={registerEdition}
              none={noEdition}
              value={view.parsedActions.editionId}
              options={editions}
            />
            <AdminMultiSelect
              name="tagIds"
              label={tagWith}
              options={tags.map((item) => ({ value: item.id, label: item.name }))}
              defaultValue={view.parsedActions.tagIds}
            />
            <p className="text-sm text-tinta-suave">{t("T-931")}</p>
            <AdminSubmitButton type="submit" className="boton-calido self-start">
              {t("T-253")}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      </Bloque>
    </section>
  );
}
