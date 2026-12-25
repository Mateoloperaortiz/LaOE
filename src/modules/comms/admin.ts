import { z } from "zod";
import { runCommand } from "@/db/tx";
import { listAllSegments } from "@/modules/people";
import { namedOptions, optionsOf } from "@/shared/admin-kit/options";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  CAMPAIGN_STATUSES,
  type CampaignInput,
  type CampaignListRow,
  campaignInputSchema,
  createCampaignAs,
  getCampaign,
  listCampaignOptions,
  listCampaigns,
  updateCampaignAs,
} from "./domain/campaigns";
import { listMessages, type MessageAdminRow } from "./domain/messages";
import {
  createTemplate,
  getTemplate,
  listTemplateOptions,
  listTemplates,
  type TemplateInput,
  type TemplateRow,
  templateInputSchema,
  updateTemplate,
} from "./domain/templates";

// Recursos del admin de Comunicaciones (ADR-017, ADR-038): plantillas y campañas por el kit (la
// campaña solo se edita en borrador; su detalle es UI a medida) y el registro de mensajes de solo
// lectura, cuyo export lleva nombre y correo y por eso exige step-up.

const emptySchema = z.object({});
type Empty = z.infer<typeof emptySchema>;

const [messagesPlural] = tList("T-1142");
const [colDate, colPerson, colChannel, colKind, colSubject, colStatus, colProvider, colCampaign] =
  tList("T-1144");
const [filterChannel, filterKind, filterStatus, filterCampaign] = tList("T-1148");

const CHANNELS = ["EMAIL", "PUSH"] as const;
const MESSAGE_KINDS = [
  "TRANSACTIONAL",
  "ANNOUNCEMENT",
  "POINTS",
  "REMINDER",
  "SURVEY",
  "CAMPAIGN",
  "WORDLE",
  "GAMER_STREAK",
] as const;
const STATUSES = ["SENT", "FAILED"] as const;
const PROVIDERS = ["console", "resend", "ses", "webpush"] as const;
// Un valor que el orden no trae llega acá como texto y cae al respaldo: por eso el tipo es abierto.
const channelLabels: Readonly<Record<string, string>> = tLabels("T-1145", CHANNELS);
const kindLabels: Readonly<Record<string, string>> = tLabels("T-1146", MESSAGE_KINDS);
const statusLabels: Readonly<Record<string, string>> = tLabels("T-1147", STATUSES);
const providerLabels: Readonly<Record<string, string>> = tLabels("T-1150", PROVIDERS);

export function channelLabel(channel: string): string {
  return channelLabels[channel] ?? channel;
}

export function kindLabel(kind: string): string {
  return kindLabels[kind] ?? kind;
}

export function statusLabel(status: string): string {
  return statusLabels[status] ?? status;
}

function providerLabel(provider: string): string {
  return providerLabels[provider] ?? provider;
}

export const messagesResource: ResourceDefinition<MessageAdminRow, Empty> = {
  key: "mensajes",
  names: { plural: messagesPlural, singular: messagesPlural },
  basePath: "/admin/mensajes",
  columns: [
    {
      key: "createdAt",
      label: colDate,
      render: (row) => formatDateTime(row.sentAt ?? row.createdAt),
    },
    {
      key: "person",
      label: colPerson,
      render: (row) => ({
        text: row.personName || row.email,
        href: `/admin/personas/${row.personId}`,
      }),
    },
    {
      key: "channel",
      label: colChannel,
      render: (row) => ({
        text: channelLabel(row.channel),
        badge: row.channel === "PUSH" ? "amarillo" : "sky",
      }),
    },
    { key: "kind", label: colKind, render: (row) => kindLabel(row.kind) },
    { key: "subject", label: colSubject, render: (row) => row.subject },
    {
      key: "status",
      label: colStatus,
      render: (row) => ({
        text: statusLabel(row.status),
        badge: row.status === "SENT" ? "azul" : "naranja",
      }),
    },
    { key: "provider", label: colProvider, render: (row) => providerLabel(row.provider) },
    { key: "campaign", label: colCampaign, render: (row) => row.campaignName },
  ],
  filters: async () => [
    {
      key: "channel",
      label: filterChannel,
      options: optionsOf(CHANNELS, channelLabels),
    },
    {
      key: "kind",
      label: filterKind,
      options: optionsOf(MESSAGE_KINDS, kindLabels),
    },
    {
      key: "status",
      label: filterStatus,
      options: optionsOf(STATUSES, statusLabels),
    },
    {
      key: "campaignId",
      label: filterCampaign,
      options: namedOptions(await listCampaignOptions()),
    },
  ],
  schema: emptySchema,
  fields: [],
  list: ({ filters, ...params }) =>
    listMessages({
      ...params,
      channel: filters.channel,
      kind: filters.kind,
      status: filters.status,
      campaignId: filters.campaignId,
    }),
  get: () => Promise.resolve(null),
  toFormValues: () => ({}),
  personalData: true,
  exportRow: (row) => ({
    fecha: (row.sentAt ?? row.createdAt).toISOString(),
    nombre: row.personName,
    correo: row.email,
    canal: channelLabel(row.channel),
    tipo: kindLabel(row.kind),
    asunto: row.subject,
    estado: statusLabel(row.status),
    proveedor: providerLabel(row.provider),
    campaña: row.campaignName,
    error: row.error,
  }),
};

const [templatesPlural] = tList("T-1115");
const [templateColSlug, templateColName, templateColSubject, templateColUpdatedAt] =
  tList("T-1116");
const [fieldSlug, fieldName, fieldSubject, fieldBody] = tList("T-1117");

const templateFields: FieldDefinition[] = [
  { name: "slug", label: fieldSlug, type: "text", required: true, placeholder: "bienvenida" },
  { name: "name", label: fieldName, type: "text", required: true },
  { name: "subject", label: fieldSubject, type: "text", required: true },
  {
    name: "body",
    label: fieldBody,
    type: "textarea",
    textVariant: "code",
    rows: 14,
    help: t("T-1118"),
  },
];

export const templatesResource: ResourceDefinition<TemplateRow, TemplateInput> = {
  key: "plantillas",
  names: { plural: templatesPlural, singular: templatesPlural },
  basePath: "/admin/plantillas",
  columns: [
    { key: "slug", label: templateColSlug, render: (row) => row.slug },
    {
      key: "name",
      label: templateColName,
      render: (row) => ({ text: row.name, href: `/admin/plantillas/${row.id}` }),
    },
    { key: "subject", label: templateColSubject, render: (row) => row.subject },
    {
      key: "updatedAt",
      label: templateColUpdatedAt,
      render: (row) => formatDateTime(row.updatedAt),
    },
  ],
  schema: templateInputSchema,
  fields: templateFields,
  list: listTemplates,
  get: getTemplate,
  toFormValues: (row) => ({
    slug: row.slug,
    name: row.name,
    subject: row.subject,
    body: row.body,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createTemplate(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateTemplate(ctx, id, input)),
  personalData: false,
  exportRow: (row) => ({
    identificador: row.slug,
    nombre: row.name,
    asunto: row.subject,
    actualizada: row.updatedAt.toISOString(),
  }),
};

const [campaignsPlural] = tList("T-1123");
const [
  campaignColName,
  campaignColTemplate,
  campaignColSegment,
  campaignColStatus,
  campaignColScheduledAt,
  campaignColSent,
] = tList("T-1125");
const [campaignFieldName, campaignFieldTemplate, campaignFieldSegment] = tList("T-1126");
const campaignStatusLabels: Readonly<Record<string, string>> = tLabels("T-1127", CAMPAIGN_STATUSES);

export function campaignStatusLabel(status: string): string {
  return campaignStatusLabels[status] ?? status;
}

const QUOTA_PROVIDERS = ["console", "resend", "ses"] as const;
const quotaProviderLabels: Readonly<Record<string, string>> = tLabels("T-3226", QUOTA_PROVIDERS);
const QUOTA_REASONS = ["BURST", "DAILY", "MONTHLY"] as const;
const quotaReasonLabels: Readonly<Record<string, string>> = tLabels("T-3225", QUOTA_REASONS);

/** Cómo nombra el cupo de correo a un proveedor; uno que no conoce sale como vino. */
export function quotaProviderLabel(provider: string): string {
  return quotaProviderLabels[provider] ?? provider;
}

/** La causa de un corte por cuota, lista para completar «rechazó un correo por …». */
export function quotaReasonLabel(reason: string): string {
  return quotaReasonLabels[reason] ?? reason;
}

function campaignBadge(status: string): "sky" | "amarillo" | "naranja" | "azul" | "paper" {
  switch (status) {
    case "SCHEDULED":
      return "amarillo";
    case "SENDING":
      return "naranja";
    case "SENT":
      return "azul";
    case "CANCELLED":
      return "paper";
    default:
      return "sky";
  }
}

export const campaignsResource: ResourceDefinition<CampaignListRow, CampaignInput> = {
  key: "campanas",
  names: { plural: campaignsPlural, singular: campaignsPlural },
  basePath: "/admin/campanas",
  columns: [
    {
      key: "name",
      label: campaignColName,
      render: (row) => ({ text: row.name, href: `/admin/campanas/${row.id}` }),
    },
    { key: "template", label: campaignColTemplate, render: (row) => row.templateName },
    { key: "segment", label: campaignColSegment, render: (row) => row.segmentName },
    {
      key: "status",
      label: campaignColStatus,
      render: (row) => ({
        text: campaignStatusLabel(row.status),
        badge: campaignBadge(row.status),
      }),
    },
    {
      key: "scheduledAt",
      label: campaignColScheduledAt,
      render: (row) => (row.scheduledAt ? formatDateTime(row.scheduledAt) : null),
    },
    {
      key: "sent",
      label: campaignColSent,
      render: (row) => (row.status === "DRAFT" ? null : `${row.sentCount} / ${row.totalCount}`),
    },
  ],
  filters: [
    {
      key: "status",
      label: campaignColStatus,
      options: optionsOf(CAMPAIGN_STATUSES, campaignStatusLabels),
    },
  ],
  schema: campaignInputSchema,
  fields: async () => [
    { name: "name", label: campaignFieldName, type: "text", required: true },
    {
      name: "templateId",
      label: campaignFieldTemplate,
      type: "select",
      required: true,
      options: namedOptions(await listTemplateOptions()),
    },
    {
      name: "segmentId",
      label: campaignFieldSegment,
      type: "select",
      required: true,
      options: namedOptions(await listAllSegments()),
    },
  ],
  list: ({ filters, ...params }) => listCampaigns({ ...params, status: filters.status }),
  get: getCampaign,
  toFormValues: (row) => ({ name: row.name, templateId: row.templateId, segmentId: row.segmentId }),
  create: createCampaignAs,
  update: updateCampaignAs,
  personalData: false,
  exportRow: (row) => ({
    nombre: row.name,
    plantilla: row.templateName,
    segmento: row.segmentName,
    estado: campaignStatusLabel(row.status),
    programada: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    total: row.totalCount,
    enviados: row.sentCount,
    fallidos: row.failedCount,
    omitidos: row.skippedCount,
  }),
};
