import { runCommand } from "@/db/tx";
import { listFormOptions } from "@/modules/forms";
import { listAllTerms } from "@/modules/terms";
import { labeledOptions, optionsOf, termOptions } from "@/shared/admin-kit/options";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import {
  type CallInput,
  type CallListRow,
  callInputSchema,
  createCall,
  getCall,
  listCalls,
  setCallStatus,
  updateCall,
} from "../domain/calls";
import { CALL_SELECTIONS, CALL_STATUSES } from "../domain/calls-pure";

// Convocatorias internas: el kit lista, crea, edita, abre y cierra; el selector de grupos lo
// compone el registro de la app (crm no importa permanence); el detalle es a medida.

const [callSingular, callPlural] = tList("T-1016");
const [
  callTitleField,
  callGroupField,
  callFormField,
  callOpensField,
  callClosesField,
  callCapacityField,
  callSelectionField,
  callStatusField,
  callEntriesField,
  callDescriptionField,
] = tList("T-1017");
const selectionLabels = tLabels("T-1018", CALL_SELECTIONS);
const callStatusLabels = tLabels("T-1019", CALL_STATUSES);
const [openCallLabel, closeCallLabel] = tList("T-1020");

const CALL_STATUS_BADGES = { DRAFT: "sky", OPEN: "amarillo", CLOSED: "paper" } as const;

export function callStatusCell(status: CallListRow["status"]) {
  return { text: callStatusLabels[status] ?? status, badge: CALL_STATUS_BADGES[status] };
}

async function callFields(): Promise<FieldDefinition[]> {
  const [terms, forms] = await Promise.all([listAllTerms(), listFormOptions()]);
  return [
    {
      name: "termId",
      label: tList("T-262")[1],
      type: "select",
      required: true,
      options: termOptions(terms),
    },
    // El grupo lo agrega el registro de la app con las opciones de permanence.
    { name: "title", label: callTitleField, type: "text", required: true },
    {
      name: "formId",
      label: callFormField,
      type: "select",
      emptyOption: t("T-1021"),
      options: labeledOptions(forms.filter((form) => form.audience === "MEMBERS")),
    },
    {
      name: "description",
      label: callDescriptionField,
      type: "textarea",
      textVariant: "code",
      rows: 6,
      help: t("T-337"),
    },
    { name: "opensAt", label: callOpensField, type: "datetime", required: true },
    { name: "closesAt", label: callClosesField, type: "datetime", required: true },
    { name: "capacity", label: callCapacityField, type: "number" },
    {
      name: "selection",
      label: callSelectionField,
      type: "select",
      required: true,
      options: optionsOf(CALL_SELECTIONS, selectionLabels),
    },
    {
      name: "status",
      label: callStatusField,
      type: "select",
      required: true,
      options: optionsOf(CALL_STATUSES, callStatusLabels),
    },
  ];
}

export const callsResource: ResourceDefinition<CallListRow, CallInput> = {
  key: "convocatorias",
  names: { singular: callSingular, plural: callPlural },
  basePath: "/admin/convocatorias",
  columns: [
    {
      key: "title",
      label: callTitleField,
      render: (row) => ({ text: row.title, href: `/admin/convocatorias/${row.id}` }),
    },
    // La columna del grupo la agrega el registro de la app.
    { key: "form", label: callFormField, render: (row) => row.formTitle },
    { key: "opensAt", label: callOpensField, render: (row) => formatDateTime(row.opensAt) },
    { key: "closesAt", label: callClosesField, render: (row) => formatDateTime(row.closesAt) },
    {
      key: "capacity",
      label: callCapacityField,
      render: (row) =>
        row.capacity === null ? null : t("T-1027", { aceptados: row.accepted, cupo: row.capacity }),
    },
    {
      key: "selection",
      label: callSelectionField,
      render: (row) => selectionLabels[row.selection] ?? row.selection,
    },
    {
      key: "status",
      label: callStatusField,
      render: (row) => callStatusCell(row.status),
    },
    { key: "entries", label: callEntriesField, render: (row) => row.entries },
  ],
  filters: [
    {
      key: "status",
      label: callStatusField,
      options: optionsOf(CALL_STATUSES, callStatusLabels),
    },
    { key: "groupId", label: callGroupField, options: [] },
  ],
  schema: callInputSchema,
  fields: callFields,
  list: ({ filters, ...params }) =>
    listCalls({ ...params, status: filters.status, groupId: filters.groupId }),
  get: getCall,
  toFormValues: (row) => ({
    termId: row.termId,
    groupId: row.groupId,
    formId: row.formId ?? "",
    title: row.title,
    description: row.description,
    opensAt: utcToBogotaInput(row.opensAt),
    closesAt: utcToBogotaInput(row.closesAt),
    capacity: row.capacity === null ? "" : String(row.capacity),
    selection: row.selection,
    status: row.status,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createCall(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateCall(ctx, id, input)),
  rowActions: [
    { key: "open", label: openCallLabel, applies: (row) => row.status !== "OPEN" },
    { key: "close", label: closeCallLabel, applies: (row) => row.status === "OPEN" },
  ],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "open" || actionKey === "close") {
      await runCommand(actor, (ctx) =>
        setCallStatus(ctx, id, actionKey === "open" ? "OPEN" : "CLOSED"),
      );
    }
  },
  personalData: false,
  exportRow: (row) => ({
    titulo: row.title,
    grupo: row.groupId,
    abre: row.opensAt.toISOString(),
    cierra: row.closesAt.toISOString(),
    cupo: row.capacity,
    seleccion: row.selection,
    estado: row.status,
    inscritos: row.entries,
    aceptados: row.accepted,
  }),
};
