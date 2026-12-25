import { runCommand } from "@/db/tx";
import { listPermissions } from "@/modules/identity";
import { optionsOf } from "@/shared/admin-kit/options";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import {
  completeTask,
  createTask,
  getTask,
  listTasks,
  TASK_KINDS,
  type TaskInput,
  type TaskRow,
  taskInputSchema,
} from "../domain/tasks";

// Recurso "Tareas" del admin kit (ADR-017): las de la persona se crean desde la Persona 360.

const [plural, singular] = tList("T-423");
const [titleField, assigneeField, dueField, statusField, personField, kindField] = tList("T-459");
const [openLabel, doneLabel] = tList("T-460");
const [general, deletionRequest, memberRequest, committeeRemoval, leaveExpired] = tList("T-461");
export const taskKindLabels: Record<(typeof TASK_KINDS)[number], string> = {
  GENERAL: general,
  DELETION_REQUEST: deletionRequest,
  REQUEST: memberRequest,
  COMMITTEE_REMOVAL: committeeRemoval,
  LEAVE_EXPIRED: leaveExpired,
  INVENTORY_INCIDENT: t("T-4501"),
};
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
      options: optionsOf(TASK_KINDS, taskKindLabels),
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
            text: taskKindLabels.INVENTORY_INCIDENT,
            href: `/admin/inventario?incidencia=${encodeURIComponent(row.inventoryIncidentId)}&persona=${encodeURIComponent(row.personId ?? "")}`,
          }
        : taskKindLabels.INVENTORY_INCIDENT;
    case "REQUEST":
      return { text: t("T-1013"), href: `/admin/solicitudes?tarea=${row.id}` };
    case "COMMITTEE_REMOVAL":
      return membershipCell(row, taskKindLabels.COMMITTEE_REMOVAL);
    case "LEAVE_EXPIRED":
      return membershipCell(row, taskKindLabels.LEAVE_EXPIRED);
    case "DELETION_REQUEST":
      return taskKindLabels.DELETION_REQUEST;
    default:
      return taskKindLabels.GENERAL;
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
