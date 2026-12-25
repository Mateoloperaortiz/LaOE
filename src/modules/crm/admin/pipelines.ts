import { runCommand } from "@/db/tx";
import { optionsOf } from "@/shared/admin-kit/options";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import {
  createPipeline,
  getPipeline,
  listPipelines,
  type PipelineInput,
  type PipelineListRow,
  pipelineInputSchema,
  setPipelineArchived,
  updatePipeline,
} from "../domain/pipelines";
import { PIPELINE_KINDS } from "../domain/pipelines-pure";

// Pipelines: crear siembra la plantilla de su tipo; el kanban es a medida.

const [pipeSingular, pipePlural] = tList("T-962");
const [pipeNameField, pipeKindField, pipeArchivedField, pipeOpenCardsField, pipeBoardField] =
  tList("T-963");
const pipeKindLabels = tLabels("T-964", PIPELINE_KINDS);
const [archiveLabel, unarchiveLabel] = tList("T-969");
const [yesLabel, noLabel] = tList("T-1058");
const pipeKindOptions = optionsOf(PIPELINE_KINDS, pipeKindLabels);

export const pipelinesResource: ResourceDefinition<PipelineListRow, PipelineInput> = {
  key: "pipelines",
  names: { singular: pipeSingular, plural: pipePlural },
  basePath: "/admin/pipelines",
  columns: [
    {
      key: "name",
      label: pipeNameField,
      render: (row) => ({ text: row.name, href: `/admin/pipelines/${row.id}` }),
    },
    {
      key: "kind",
      label: pipeKindField,
      render: (row) => pipeKindLabels[row.kind] ?? row.kind,
    },
    {
      key: "archived",
      label: pipeArchivedField,
      render: (row) =>
        row.isArchived ? { text: yesLabel, badge: "paper" } : { text: noLabel, badge: "sky" },
    },
    { key: "open", label: pipeOpenCardsField, render: (row) => row.openCards },
    {
      key: "board",
      label: pipeBoardField,
      render: (row) => ({ text: t("T-968"), href: `/admin/pipelines/${row.id}` }),
    },
  ],
  filters: [
    { key: "kind", label: pipeKindField, options: pipeKindOptions },
    {
      key: "archived",
      label: pipeArchivedField,
      options: [
        { value: "no", label: noLabel },
        { value: "yes", label: yesLabel },
      ],
    },
  ],
  schema: pipelineInputSchema,
  fields: [
    { name: "name", label: pipeNameField, type: "text", required: true },
    {
      name: "kind",
      label: pipeKindField,
      type: "select",
      required: true,
      lockedOnEdit: true,
      options: pipeKindOptions,
    },
  ],
  list: ({ filters, ...params }) =>
    listPipelines({ ...params, kind: filters.kind, archived: filters.archived }),
  get: getPipeline,
  toFormValues: (row) => ({ name: row.name, kind: row.kind }),
  create: (actor, input) => runCommand(actor, (ctx) => createPipeline(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updatePipeline(ctx, id, input)),
  rowActions: [
    { key: "archive", label: archiveLabel, applies: (row) => !row.isArchived },
    { key: "unarchive", label: unarchiveLabel, applies: (row) => row.isArchived },
  ],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "archive" || actionKey === "unarchive") {
      await runCommand(actor, (ctx) => setPipelineArchived(ctx, id, actionKey === "archive"));
    }
  },
  personalData: false,
  exportRow: (row) => ({
    nombre: row.name,
    tipo: row.kind,
    archivado: row.isArchived ? yesLabel : noLabel,
    tarjetas_abiertas: row.openCards,
  }),
};
