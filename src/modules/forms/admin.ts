import { z } from "zod";
import { runCommand } from "@/db/tx";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import {
  createForm,
  type FormInput,
  type FormListRow,
  formInputSchema,
  getForm,
  listForms,
  setFormStatus,
  updateForm,
} from "./domain/forms";
import { parseFields } from "./domain/pure";
import { getRegistration, listRegistrations, type RegistrationRow } from "./domain/registrations";
import { getSubmission, listSubmissions, type SubmissionListRow } from "./domain/submissions";

// Recursos del admin de formularios (ADR-017, ADR-037): el listado, crear, editar, abrir y cerrar van
// por el kit; los campos y las acciones se editan en el constructor a medida (/admin/formularios/[id]).

const emptySchema = z.object({});
type Empty = z.infer<typeof emptySchema>;

const [formsSingular, formsPlural] = tList("T-909");
const [
  slugLabel,
  titleLabel,
  descriptionLabel,
  audienceLabel,
  statusLabel,
  opensAtLabel,
  closesAtLabel,
  maxSubmissionsLabel,
  allowMultipleLabel,
  consentRequiredLabel,
  thanksLabel,
  submissionsLabel,
] = tList("T-910");
const [publicLabel, membersLabel] = tList("T-911");
const [draftLabel, openLabel, closedLabel] = tList("T-912");
const [openActionLabel, closeActionLabel] = tList("T-913");

const audienceOptions = [
  { value: "PUBLIC", label: publicLabel },
  { value: "MEMBERS", label: membersLabel },
];
const statusOptions = [
  { value: "DRAFT", label: draftLabel },
  { value: "OPEN", label: openLabel },
  { value: "CLOSED", label: closedLabel },
];

export function formStatusCell(status: FormListRow["status"]) {
  if (status === "OPEN") {
    return { text: openLabel, badge: "amarillo" as const };
  }
  if (status === "CLOSED") {
    return { text: closedLabel, badge: "paper" as const };
  }
  return { text: draftLabel, badge: "sky" as const };
}

const formFields: FieldDefinition[] = [
  {
    name: "slug",
    label: slugLabel,
    type: "text",
    required: true,
    placeholder: "admision-2026-2",
    help: t("T-916", { identificador: "…" }),
  },
  { name: "title", label: titleLabel, type: "text", required: true },
  {
    name: "description",
    label: descriptionLabel,
    type: "textarea",
    textVariant: "code",
    rows: 8,
    help: t("T-337"),
  },
  {
    name: "audience",
    label: audienceLabel,
    type: "select",
    required: true,
    options: audienceOptions,
  },
  { name: "status", label: statusLabel, type: "select", required: true, options: statusOptions },
  { name: "opensAt", label: opensAtLabel, type: "datetime" },
  { name: "closesAt", label: closesAtLabel, type: "datetime" },
  { name: "maxSubmissions", label: maxSubmissionsLabel, type: "number" },
  { name: "allowMultiple", label: allowMultipleLabel, type: "checkbox" },
  { name: "consentRequired", label: consentRequiredLabel, type: "checkbox", help: t("T-934") },
  {
    name: "thanks",
    label: thanksLabel,
    type: "textarea",
    textVariant: "code",
    rows: 4,
    help: t("T-337"),
  },
];

export const formsResource: ResourceDefinition<FormListRow, FormInput> = {
  key: "formularios",
  names: { singular: formsSingular, plural: formsPlural },
  basePath: "/admin/formularios",
  columns: [
    {
      key: "title",
      label: titleLabel,
      render: (row) => ({ text: row.title, href: `/admin/formularios/${row.id}` }),
    },
    { key: "slug", label: slugLabel, render: (row) => `/f/${row.slug}` },
    {
      key: "audience",
      label: audienceLabel,
      render: (row) => (row.audience === "PUBLIC" ? publicLabel : membersLabel),
    },
    { key: "status", label: statusLabel, render: (row) => formStatusCell(row.status) },
    {
      key: "closesAt",
      label: closesAtLabel,
      render: (row) => (row.closesAt ? formatDateTime(row.closesAt) : null),
    },
    {
      key: "submissions",
      label: submissionsLabel,
      render: (row) => ({
        text: String(row.submissionCount),
        href: `/admin/formularios/${row.id}/respuestas`,
      }),
    },
  ],
  filters: [
    { key: "audience", label: audienceLabel, options: audienceOptions },
    { key: "status", label: statusLabel, options: statusOptions },
  ],
  schema: formInputSchema,
  fields: formFields,
  list: ({ filters, ...params }) =>
    listForms({ ...params, audience: filters.audience, status: filters.status }),
  get: getForm,
  toFormValues: (row) => ({
    slug: row.slug,
    title: row.title,
    description: row.description,
    audience: row.audience,
    status: row.status,
    opensAt: row.opensAt ? utcToBogotaInput(row.opensAt) : "",
    closesAt: row.closesAt ? utcToBogotaInput(row.closesAt) : "",
    maxSubmissions: row.maxSubmissions === null ? "" : String(row.maxSubmissions),
    allowMultiple: row.allowMultiple ? "on" : "",
    consentRequired: row.consentRequired ? "on" : "",
    thanks: row.thanks ?? "",
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createForm(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateForm(ctx, id, input)),
  rowActions: [
    { key: "open", label: openActionLabel, applies: (row) => row.status !== "OPEN" },
    { key: "close", label: closeActionLabel, applies: (row) => row.status === "OPEN" },
  ],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "open" || actionKey === "close") {
      await runCommand(actor, (ctx) =>
        setFormStatus(ctx, id, actionKey === "open" ? "OPEN" : "CLOSED"),
      );
    }
  },
  personalData: false,
  exportRow: (row) => ({
    identificador: row.slug,
    titulo: row.title,
    audiencia: row.audience,
    estado: row.status,
    abre: row.opensAt ? row.opensAt.toISOString() : null,
    cierra: row.closesAt ? row.closesAt.toISOString() : null,
    tope: row.maxSubmissions,
    respuestas: row.submissionCount,
    campos: parseFields(row.fields)
      .map((field) => field.key)
      .join(" "),
  }),
};

// Respuestas: solo lectura, anidadas bajo /admin/formularios/[id]/respuestas con el formulario fijado.

const [submissionSingular, submissionPlural] = tList("T-935");
const [
  submittedAtLabel,
  submitterNameLabel,
  submitterEmailLabel,
  personLabel,
  ,
  consentLabel,
  ipLabel,
] = tList("T-936");
const [yes, no] = tList("T-1058");

function answerCells(answers: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(answers)) {
    if (Array.isArray(value)) {
      out[key] = value.join("; ");
    } else if (typeof value === "boolean") {
      out[key] = value ? yes : no;
    } else if (typeof value === "string" || typeof value === "number") {
      out[key] = value;
    } else {
      out[key] = null;
    }
  }
  return out;
}

export const submissionsResource: ResourceDefinition<SubmissionListRow, Empty> = {
  key: "respuestas",
  names: { singular: submissionSingular, plural: submissionPlural },
  basePath: "/admin/formularios",
  columns: [
    { key: "createdAt", label: submittedAtLabel, render: (row) => formatDateTime(row.createdAt) },
    {
      key: "name",
      label: submitterNameLabel,
      render: (row) => ({
        text:
          row.personName ?? (`${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.email),
        href: `/admin/formularios/${row.formId}/respuestas?ver=${row.id}`,
      }),
    },
    { key: "email", label: submitterEmailLabel, render: (row) => row.email },
    {
      key: "person",
      label: personLabel,
      render: (row) =>
        row.personId
          ? { text: row.personName ?? row.email, href: `/admin/personas/${row.personId}` }
          : null,
    },
    {
      key: "consent",
      label: consentLabel,
      render: (row) => (row.consentAcceptedAt ? yes : no),
    },
    { key: "ip", label: ipLabel, render: (row) => row.ip },
  ],
  filters: [{ key: "formId", label: formsSingular, options: [] }],
  schema: emptySchema,
  fields: [],
  list: ({ filters, ...params }) => listSubmissions({ ...params, formId: filters.formId }),
  get: getSubmission,
  toFormValues: () => ({}),
  personalData: true,
  exportRow: (row) => ({
    fecha: row.createdAt.toISOString(),
    nombre: row.firstName ?? row.personName ?? "",
    apellido: row.lastName ?? "",
    correo: row.email,
    consentimiento: row.consentAcceptedAt ? yes : no,
    ip: row.ip,
    ...answerCells(row.answers),
  }),
};

// Inscritos de una edición: solo lectura, anidados bajo /admin/eventos/[id]/ediciones/[edicionId]/inscritos.

const [registrationSingular, registrationPlural] = tList("T-940");
const [registrantNameLabel, registrantEmailLabel, registrationStatusLabel, registeredAtLabel] =
  tList("T-941");
const [registeredLabel, cancelledLabel] = tList("T-942");

export const registrationsResource: ResourceDefinition<RegistrationRow, Empty> = {
  key: "inscritos",
  names: { singular: registrationSingular, plural: registrationPlural },
  basePath: "/admin/eventos",
  columns: [
    {
      key: "fullName",
      label: registrantNameLabel,
      render: (row) => ({ text: row.fullName, href: `/admin/personas/${row.personId}` }),
    },
    { key: "email", label: registrantEmailLabel, render: (row) => row.email },
    {
      key: "status",
      label: registrationStatusLabel,
      render: (row) =>
        row.status === "REGISTERED"
          ? { text: registeredLabel, badge: "amarillo" as const }
          : { text: cancelledLabel, badge: "paper" as const },
    },
    { key: "createdAt", label: registeredAtLabel, render: (row) => formatDateTime(row.createdAt) },
  ],
  filters: [{ key: "editionId", label: tList("T-333")[1], options: [] }],
  schema: emptySchema,
  fields: [],
  list: ({ filters, ...params }) =>
    listRegistrations({ ...params, editionId: filters.editionId ?? "" }),
  get: getRegistration,
  toFormValues: () => ({}),
  personalData: true,
  exportRow: (row) => ({
    nombre: row.fullName.split(" ")[0] ?? row.fullName,
    apellido: row.fullName.split(" ").slice(1).join(" "),
    correo: row.email,
    estado: row.status,
    inscrito_el: row.createdAt.toISOString(),
  }),
};
