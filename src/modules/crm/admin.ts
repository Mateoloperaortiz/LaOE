import { runCommand } from "@/db/tx";
import { listFormOptions } from "@/modules/forms";
import { listPermissions } from "@/modules/identity";
import { listAllTerms } from "@/modules/terms";
import { labeledOptions, namedOptions, optionsOf, termOptions } from "@/shared/admin-kit/options";
import { statusOptions as publicationOptions } from "@/shared/admin-kit/publication";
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
} from "./domain/calls";
import { CALL_SELECTIONS, CALL_STATUSES } from "./domain/calls-pure";
import {
  createOpportunity,
  getOpportunity,
  listOpportunities,
  OPPORTUNITY_AUDIENCES,
  OPPORTUNITY_KINDS,
  type OpportunityInput,
  type OpportunityRow,
  opportunityInputSchema,
  updateOpportunity,
} from "./domain/opportunities";
import {
  createOrganization,
  getOrganization,
  listOrganizationOptions,
  listOrganizations,
  ORGANIZATION_KINDS,
  type OrganizationInput,
  type OrganizationListRow,
  organizationInputSchema,
  updateOrganization,
} from "./domain/organizations";
import {
  createPipeline,
  getPipeline,
  listPipelines,
  type PipelineInput,
  type PipelineListRow,
  pipelineInputSchema,
  setPipelineArchived,
  updatePipeline,
} from "./domain/pipelines";
import { PIPELINE_KINDS } from "./domain/pipelines-pure";
import {
  completeTask,
  createTask,
  getTask,
  listTasks,
  type TaskInput,
  type TaskRow,
  taskInputSchema,
} from "./domain/tasks";

// Recurso "Tareas" del admin kit (ADR-017): las de la persona se crean desde la Persona 360.

const [plural, singular] = tList("T-423");
const [titleField, assigneeField, dueField, statusField, personField, kindField] = tList("T-459");
const [openLabel, doneLabel] = tList("T-460");
const [
  generalLabel,
  deletionRequestLabel,
  memberRequestLabel,
  committeeRemovalLabel,
  leaveExpiredLabel,
] = tList("T-461");
const [mineLabel, unassignedLabel, allLabel] = tList("T-463");

/** Las tareas se asignan a quien tiene permiso ADMIN. */
export async function assigneeOptions(): Promise<Array<{ value: string; label: string }>> {
  const { rows } = await listPermissions({ q: "", code: "ADMIN", page: 1, pageSize: 100 });
  return rows.map((row) => ({ value: row.personId, label: row.personName.trim() }));
}

async function taskFields(): Promise<FieldDefinition[]> {
  return [
    { name: "title", label: titleField, type: "text", required: true },
    { name: "assigneeId", label: assigneeField, type: "select", options: await assigneeOptions() },
    { name: "dueAt", label: dueField, type: "datetime" },
    {
      name: "kind",
      label: kindField,
      type: "select",
      required: true,
      options: [
        { value: "GENERAL", label: generalLabel },
        { value: "DELETION_REQUEST", label: deletionRequestLabel },
        { value: "REQUEST", label: memberRequestLabel },
        { value: "COMMITTEE_REMOVAL", label: committeeRemovalLabel },
        { value: "LEAVE_EXPIRED", label: leaveExpiredLabel },
        { value: "INVENTORY_INCIDENT", label: t("T-4501") },
      ],
    },
  ];
}

/** La tarea sobre la membresía de alguien lleva a esa pestaña de su ficha. */
function membershipCell(row: TaskRow, text: string) {
  return row.personId ? { text, href: `/admin/personas/${row.personId}?pestana=membresia` } : text;
}

function taskKindCell(row: TaskRow) {
  switch (row.kind) {
    case "INVENTORY_INCIDENT":
      return row.inventoryIncidentId
        ? {
            text: t("T-4501"),
            href: `/admin/inventario?incidencia=${encodeURIComponent(row.inventoryIncidentId)}&persona=${encodeURIComponent(row.personId ?? "")}`,
          }
        : t("T-4501");
    case "REQUEST":
      return { text: t("T-1013"), href: `/admin/solicitudes?tarea=${row.id}` };
    case "COMMITTEE_REMOVAL":
      return membershipCell(row, committeeRemovalLabel);
    case "LEAVE_EXPIRED":
      return membershipCell(row, leaveExpiredLabel);
    case "DELETION_REQUEST":
      return deletionRequestLabel;
    default:
      return generalLabel;
  }
}

export const tasksResource: ResourceDefinition<TaskRow, TaskInput> = {
  key: "tareas",
  names: { plural, singular },
  basePath: "/admin/tareas",
  columns: [
    { key: "title", label: titleField, render: (row) => row.title },
    { key: "assignee", label: assigneeField, render: (row) => row.assigneeName ?? unassignedLabel },
    {
      key: "dueAt",
      label: dueField,
      render: (row) => (row.dueAt ? formatDateTime(row.dueAt) : null),
    },
    {
      key: "status",
      label: statusField,
      render: (row) =>
        row.status === "OPEN"
          ? { text: openLabel, badge: "amarillo" }
          : { text: doneLabel, badge: "paper" },
    },
    {
      key: "person",
      label: personField,
      render: (row) =>
        row.personId && row.personName
          ? { text: row.personName, href: `/admin/personas/${row.personId}` }
          : null,
    },
    {
      key: "organization",
      label: tList("T-948")[0],
      render: (row) =>
        row.organizationId && row.organizationName
          ? { text: row.organizationName, href: `/admin/organizaciones/${row.organizationId}` }
          : null,
    },
    {
      key: "kind",
      label: kindField,
      render: taskKindCell,
    },
  ],
  filters: [
    {
      key: "status",
      label: statusField,
      options: [
        { value: "OPEN", label: openLabel },
        { value: "DONE", label: doneLabel },
      ],
    },
    {
      key: "assignee",
      label: assigneeField,
      options: [
        { value: "mine", label: mineLabel },
        { value: "unassigned", label: unassignedLabel },
        { value: "all", label: allLabel },
      ],
    },
  ],
  schema: taskInputSchema,
  fields: taskFields,
  list: ({ filters, actor, ...params }) =>
    listTasks({
      ...params,
      status: filters.status,
      assignee: filters.assignee,
      actorId: actor?.personId,
    }),
  get: getTask,
  toFormValues: (row) => ({
    title: row.title,
    assigneeId: row.assigneeId ?? "",
    dueAt: row.dueAt ? utcToBogotaInput(row.dueAt) : "",
    kind: row.kind,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createTask(ctx, input)),
  rowActions: [{ key: "done", label: t("T-462"), applies: (row) => row.status === "OPEN" }],
  batchActions: ["done"],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "done") {
      await runCommand(actor, (ctx) => completeTask(ctx, id));
    }
  },
  // El CSV lleva el nombre de la persona y el del responsable, y el título puede traer el motivo.
  personalData: true,
  exportRow: (row) => ({
    titulo: row.title,
    responsable: row.assigneeName,
    vence: row.dueAt ? row.dueAt.toISOString() : null,
    estado: row.status,
    persona: row.personName,
    organizacion: row.organizationName,
    tipo: row.kind,
  }),
};

// Organizaciones (ADR-037): el kit lista, crea y edita; el detalle a medida lleva contactos, notas,
// tareas, etiquetas y tarjetas.

const [orgSingular, orgPlural] = tList("T-947");
const [orgNameField, orgKindField, orgWebsiteField, orgNotesField, orgContactsField, orgTagsField] =
  tList("T-948");
const orgKindLabels = tLabels("T-949", ORGANIZATION_KINDS);
const orgKindOptions = optionsOf(ORGANIZATION_KINDS, orgKindLabels);

export const organizationsResource: ResourceDefinition<OrganizationListRow, OrganizationInput> = {
  key: "organizaciones",
  names: { singular: orgSingular, plural: orgPlural },
  basePath: "/admin/organizaciones",
  columns: [
    {
      key: "name",
      label: orgNameField,
      render: (row) => ({ text: row.name, href: `/admin/organizaciones/${row.id}` }),
    },
    {
      key: "kind",
      label: orgKindField,
      render: (row) => orgKindLabels[row.kind] ?? row.kind,
    },
    {
      key: "website",
      label: orgWebsiteField,
      render: (row) => (row.website ? { text: row.website, href: row.website } : null),
    },
    { key: "contacts", label: orgContactsField, render: (row) => row.contactCount },
    { key: "tags", label: orgTagsField, render: (row) => row.tagNames.join(", ") || null },
  ],
  filters: [{ key: "kind", label: orgKindField, options: orgKindOptions }],
  schema: organizationInputSchema,
  fields: [
    { name: "name", label: orgNameField, type: "text", required: true },
    { name: "kind", label: orgKindField, type: "select", required: true, options: orgKindOptions },
    { name: "website", label: orgWebsiteField, type: "url" },
    {
      name: "notes",
      label: orgNotesField,
      type: "textarea",
      textVariant: "code",
      rows: 8,
      help: t("T-337"),
    },
  ],
  list: ({ filters, ...params }) => listOrganizations({ ...params, kind: filters.kind }),
  get: getOrganization,
  toFormValues: (row) => ({
    name: row.name,
    kind: row.kind,
    website: row.website ?? "",
    notes: row.notes,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createOrganization(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateOrganization(ctx, id, input)),
  inlineEdit: { name: "name", kind: "kind", website: "website" },
  personalData: false,
  exportRow: (row) => ({
    nombre: row.name,
    tipo: row.kind,
    sitio_web: row.website,
    contactos: row.contactCount,
    etiquetas: row.tagNames.join("; "),
  }),
};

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

// Oportunidades de los aliados (ADR-186): ADMIN las publica para miembros, egresados o los dos.

const [
  opportunitiesPlural,
  opportunitySingular,
  opportunityOrganizationField,
  opportunityKindField,
  opportunityAudienceField,
  opportunityTitleField,
  opportunityDescriptionField,
  opportunityLinkField,
  opportunityClosesField,
  opportunityStatusField,
] = tList("T-5023");
const [opportunityDraftLabel, opportunityPublishedLabel] = tList("T-288");
const opportunityKindLabels = tLabels("T-5018", OPPORTUNITY_KINDS);
const opportunityAudienceLabels = tLabels("T-5022", OPPORTUNITY_AUDIENCES);

export const opportunitiesResource: ResourceDefinition<OpportunityRow, OpportunityInput> = {
  key: "oportunidades",
  names: { plural: opportunitiesPlural, singular: opportunitySingular },
  basePath: "/admin/oportunidades",
  columns: [
    { key: "title", label: opportunityTitleField, render: (row) => row.title },
    {
      key: "organization",
      label: opportunityOrganizationField,
      render: (row) => row.organizationName,
    },
    { key: "kind", label: opportunityKindField, render: (row) => opportunityKindLabels[row.kind] },
    {
      key: "audience",
      label: opportunityAudienceField,
      render: (row) => opportunityAudienceLabels[row.audience],
    },
    { key: "closesOn", label: opportunityClosesField, render: (row) => row.closesOn },
    {
      key: "status",
      label: opportunityStatusField,
      render: (row) =>
        row.status === "PUBLISHED"
          ? { text: opportunityPublishedLabel, badge: "sky" }
          : { text: opportunityDraftLabel, badge: "paper" },
    },
  ],
  schema: opportunityInputSchema,
  fields: async () => {
    const organizations = await listOrganizationOptions();
    return [
      {
        name: "organizationId",
        label: opportunityOrganizationField,
        type: "select",
        required: true,
        options: namedOptions(organizations),
      },
      {
        name: "kind",
        label: opportunityKindField,
        type: "select",
        required: true,
        options: optionsOf(OPPORTUNITY_KINDS, opportunityKindLabels),
      },
      {
        name: "audience",
        label: opportunityAudienceField,
        type: "select",
        required: true,
        options: optionsOf(OPPORTUNITY_AUDIENCES, opportunityAudienceLabels),
      },
      { name: "title", label: opportunityTitleField, type: "text", required: true },
      {
        name: "description",
        label: opportunityDescriptionField,
        type: "textarea",
        textVariant: "code",
        rows: 8,
        help: t("T-337"),
      },
      { name: "url", label: opportunityLinkField, type: "url" },
      { name: "closesOn", label: opportunityClosesField, type: "date" },
      {
        name: "status",
        label: opportunityStatusField,
        type: "select",
        required: true,
        options: publicationOptions,
      },
    ];
  },
  list: listOpportunities,
  get: getOpportunity,
  toFormValues: (row) => ({
    organizationId: row.organizationId,
    kind: row.kind,
    audience: row.audience,
    title: row.title,
    description: row.description,
    url: row.url ?? "",
    closesOn: row.closesOn ?? "",
    status: row.status,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createOpportunity(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateOpportunity(ctx, id, input)),
  inlineEdit: { title: "title" },
  personalData: false,
  exportRow: (row) => ({
    titulo: row.title,
    organizacion: row.organizationName,
    tipo: row.kind,
    publico: row.audience,
    cierra: row.closesOn,
    estado: row.status,
  }),
};
