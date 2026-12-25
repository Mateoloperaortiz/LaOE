import { TextField } from "@/app/admin/_kit/fields";
import { RecordButton, RecordForm } from "@/app/admin/_kit/RecordForm";
import type { getBoard } from "@/modules/crm";
import { ResourcePanel } from "@/shared/admin-kit";
import { Casilla } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ErrorNotice } from "@/shared/ui/Notice";
import { deleteStageAction, moveStageAction, saveStageAction } from "../actions";

type Stage = Awaited<ReturnType<typeof getBoard>>[number];

/** Las etapas del pipeline: renombrar, marcar ganada o perdida, ordenar, borrar y agregar. */
export function StagesPanel({
  pipelineId,
  stages,
  error,
}: {
  pipelineId: string;
  stages: readonly Stage[];
  error: string;
}) {
  const [up, down, remove] = tList("T-929");
  return (
    <ResourcePanel
      title={t("T-977")}
      closeHref={`/admin/pipelines/${pipelineId}`}
      closeLabel={t("T-291")}
    >
      <ErrorNotice look="box">{error}</ErrorNotice>
      <ol className="flex list-none flex-col gap-4 p-0">
        {stages.map((stage, index) => {
          const ids = { pipelineId, stageId: stage.id };
          return (
            <li key={stage.id} className="flex flex-col gap-2 rounded-xl border border-borde p-3">
              <RecordForm action={saveStageAction} hidden={ids} className="flex flex-col gap-2">
                <StageFields stage={stage} />
                <AdminSubmitButton className="boton-secundario self-start">
                  {t("T-253")}
                </AdminSubmitButton>
              </RecordForm>
              <div className="flex flex-wrap gap-2">
                {index > 0 ? (
                  <RecordButton action={moveStageAction} hidden={{ ...ids, direction: "up" }}>
                    {up}
                  </RecordButton>
                ) : null}
                {index < stages.length - 1 ? (
                  <RecordButton action={moveStageAction} hidden={{ ...ids, direction: "down" }}>
                    {down}
                  </RecordButton>
                ) : null}
                <RecordButton action={deleteStageAction} hidden={ids}>
                  {remove}
                </RecordButton>
              </div>
            </li>
          );
        })}
      </ol>
      <RecordForm
        action={saveStageAction}
        hidden={{ pipelineId }}
        className="flex flex-col gap-2 rounded-xl border border-borde border-dashed p-3"
      >
        <StageFields />
        <AdminSubmitButton className="boton-calido self-start">{t("T-251")}</AdminSubmitButton>
      </RecordForm>
    </ResourcePanel>
  );
}

function StageFields({ stage }: { stage?: Stage }) {
  const [name, won, lost] = tList("T-978");
  return (
    <>
      <TextField
        id={stage ? `e-name-${stage.id}` : "e-new"}
        label={name}
        name="name"
        required
        defaultValue={stage?.name}
      />
      <div className="flex gap-4">
        <Casilla
          id={stage ? `e-won-${stage.id}` : "e-new-won"}
          name="isWon"
          label={won}
          defaultChecked={stage?.isWon ?? false}
        />
        <Casilla
          id={stage ? `e-lost-${stage.id}` : "e-new-lost"}
          name="isLost"
          label={lost}
          defaultChecked={stage?.isLost ?? false}
        />
      </div>
    </>
  );
}
