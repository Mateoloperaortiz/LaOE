import { runCommand } from "@/db/tx";
import { exportLimitWarning } from "@/shared/admin-kit/export-limit";
import { codedOptions, namedOptions, optionsOf } from "@/shared/admin-kit/options";
import {
  type FieldDefinition,
  MULTI_SEPARATOR,
  type ResourceDefinition,
} from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { listCommitteeRoles } from "../domain/committee-memberships";
import { listAllCommittees } from "../domain/committees";
import {
  createSegment,
  getSegment,
  listSegments,
  type SegmentInput,
  type SegmentRow,
  segmentInputSchema,
  updateSegment,
} from "../domain/segments";
import {
  createTag,
  getTag,
  listAllTags,
  listTags,
  type TagInput,
  type TagRow,
  tagInputSchema,
  updateTag,
} from "../domain/tags";
import { membershipStatusOptions, stageOptions } from "./labels";

// Etiquetas: marcas libres sobre personas (02-crm.md).

const [tagsPlural, tagSingular] = tList("T-422");
const [tagNameLabel, tagColorLabel] = tList("T-465");

export const tagsResource: ResourceDefinition<TagRow, TagInput> = {
  key: "etiquetas",
  names: { plural: tagsPlural, singular: tagSingular },
  basePath: "/admin/etiquetas",
  columns: [
    { key: "name", label: tagNameLabel, render: (row) => row.name },
    { key: "color", label: tagColorLabel, render: (row) => row.color },
  ],
  schema: tagInputSchema,
  fields: [
    { name: "name", label: tagNameLabel, type: "text", required: true },
    { name: "color", label: tagColorLabel, type: "color" },
  ],
  list: listTags,
  get: getTag,
  toFormValues: (row) => ({ name: row.name, color: row.color ?? "" }),
  create: (actor, input) => runCommand(actor, (ctx) => createTag(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateTag(ctx, id, input)),
  inlineEdit: { name: "name" },
  personalData: false,
  exportRow: (row) => ({ nombre: row.name, color: row.color }),
};

// Segmentos: filtros guardados con conteo y export de personas (con step-up, por /api/export/personas).

const [segmentsPlural, segmentSingular] = tList("T-424");
const segmentFieldLabels = tList("T-468");
const ENTRY_CODES = ["ANY", "NEW", "VETERAN"] as const;
const CONSENT_CODES = ["ANY", "COMMS_YES", "COMMS_NO", "PHOTO_YES", "MEMORIAL_YES"] as const;
const entryOptions = optionsOf(ENTRY_CODES, tLabels("T-469", ENTRY_CODES));
const consentOptions = optionsOf(CONSENT_CODES, tLabels("T-470", CONSENT_CODES));

async function segmentFields(): Promise<FieldDefinition[]> {
  const [committees, roles, tags] = await Promise.all([
    listAllCommittees(),
    listCommitteeRoles(),
    listAllTags(),
  ]);
  return [
    { name: "name", label: segmentFieldLabels[0], type: "text", required: true },
    {
      name: "stages",
      label: segmentFieldLabels[1],
      type: "multiselect",
      options: stageOptions,
    },
    {
      name: "statuses",
      label: segmentFieldLabels[2],
      type: "multiselect",
      options: membershipStatusOptions,
    },
    {
      name: "entry",
      label: segmentFieldLabels[3],
      type: "select",
      options: entryOptions,
    },
    {
      name: "committeeIds",
      label: segmentFieldLabels[4],
      type: "multiselect",
      options: namedOptions(committees),
    },
    {
      name: "roleCodes",
      label: segmentFieldLabels[5],
      type: "multiselect",
      options: codedOptions(roles),
    },
    {
      name: "tagIds",
      label: segmentFieldLabels[6],
      type: "multiselect",
      options: namedOptions(tags),
    },
    {
      name: "consent",
      label: segmentFieldLabels[7],
      type: "select",
      options: consentOptions,
    },
    { name: "program", label: segmentFieldLabels[8], type: "text" },
  ];
}

export const segmentsResource: ResourceDefinition<SegmentRow, SegmentInput> = {
  key: "segmentos",
  names: { plural: segmentsPlural, singular: segmentSingular },
  basePath: "/admin/segmentos",
  columns: [
    { key: "name", label: segmentFieldLabels[0], render: (row) => row.name },
    { key: "count", label: t("T-471"), render: (row) => row.count },
    {
      key: "export",
      label: t("T-472"),
      // El exporte nombra en `pantalla` la lista que lo origina, para volver a ella si pide el paso
      // de seguridad (ADR-113).
      render: (row) => {
        const note = exportLimitWarning(row.count);
        return {
          text: t("T-472"),
          href: `/api/export/personas?segmento=${row.id}&pantalla=%2Fadmin%2Fsegmentos`,
          ...(note ? { note } : {}),
        };
      },
    },
    {
      key: "createdAt",
      label: t("T-295").split("·")[0]?.trim() ?? "",
      render: (row) => formatDateTime(row.createdAt),
    },
  ],
  schema: segmentInputSchema,
  fields: segmentFields,
  list: listSegments,
  get: getSegment,
  toFormValues: (row) => ({
    name: row.name,
    stages: row.filter.stages.join(MULTI_SEPARATOR),
    statuses: row.filter.statuses.join(MULTI_SEPARATOR),
    entry: row.filter.entry,
    committeeIds: row.filter.committeeIds.join(MULTI_SEPARATOR),
    roleCodes: row.filter.roleCodes.join(MULTI_SEPARATOR),
    tagIds: row.filter.tagIds.join(MULTI_SEPARATOR),
    consent: row.filter.consent,
    program: row.filter.program,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createSegment(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateSegment(ctx, id, input)),
  personalData: false,
  exportRow: (row) => ({
    nombre: row.name,
    personas: row.count,
    filtro: JSON.stringify(row.filter),
  }),
};
