import { SelectField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { listPipelineOptions } from "@/modules/crm";
import type { listEditionOptions } from "@/modules/events";
import type { FormView } from "@/modules/forms";
import type { TagRow } from "@/modules/people";
import { AdminBlock, AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { labeledOptions, namedOptions } from "@/shared/admin-kit/options";
import { t, tList } from "@/shared/copy";
import { saveActionsAction } from "../actions";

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
  tags: TagRow[];
}) {
  const [createPerson, enterPipeline, registerEdition, tagWith] = tList("T-930");
  const [noPipeline, noEdition] = tList("T-932");
  return (
    <section aria-labelledby="acciones" className="flex flex-col gap-4">
      <h2 id="acciones" className="text-display-md">
        {t("T-919")}
      </h2>
      <AdminBlock title={t("T-919")}>
        <RecordForm
          action={saveActionsAction}
          hidden={{ formId: view.id }}
          className="flex flex-col gap-4"
        >
          <AdminCheckbox
            id="createPerson"
            name="createPerson"
            label={createPerson}
            defaultChecked={view.parsedActions.createPerson}
          />
          <SelectField
            id="pipelineId"
            label={enterPipeline}
            name="pipelineId"
            defaultValue={view.parsedActions.pipelineId ?? ""}
            blank={noPipeline}
            options={namedOptions(pipelines)}
          />
          <SelectField
            id="editionId"
            label={registerEdition}
            name="editionId"
            defaultValue={view.parsedActions.editionId ?? ""}
            blank={noEdition}
            options={labeledOptions(editions)}
          />
          <AdminMultiSelect
            name="tagIds"
            label={tagWith}
            options={namedOptions(tags)}
            defaultValue={view.parsedActions.tagIds}
          />
          <p className="text-sm text-tinta-suave">{t("T-931")}</p>
          <AdminSubmitButton type="submit" className="boton-calido self-start">
            {t("T-253")}
          </AdminSubmitButton>
        </RecordForm>
      </AdminBlock>
    </section>
  );
}
