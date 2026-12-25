import { readdirSync } from "node:fs";
import { z } from "zod";
import { runCommand } from "@/db/tx";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { exportLimitWarning } from "@/shared/admin-kit/export-limit";
import { codedOptions, namedOptions, optionsOf, termOptions } from "@/shared/admin-kit/options";
import {
  statusCell as publicationCell,
  statusOptions as publicationOptions,
} from "@/shared/admin-kit/publication";
import type {
  Badge,
  FieldDefinition,
  FilterOption,
  ResourceDefinition,
} from "@/shared/admin-kit/types";
import { MULTI_SEPARATOR } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { COMMITTEE_CAPABILITIES } from "./domain/capabilities";
import { type CommitteeRoleRow, listCommitteeRoles } from "./domain/committee-memberships";
import {
  type CommitteeInput,
  type CommitteeRow,
  committeeInputSchema,
  createCommittee,
  getCommittee,
  listAllCommittees,
  listCommittees,
  updateCommittee,
} from "./domain/committees";
import {
  assignMentor,
  getMentorship,
  listMentorshipOptions,
  listMentorships,
  type MentorshipInput,
  type MentorshipRow,
  mentorshipInputSchema,
  reassignMentor,
  removeMentorship,
} from "./domain/mentorship";
import { DOCUMENT_TYPE_CODES } from "./domain/person-pure";
import {
  createPerson,
  listPeople,
  type PersonInput,
  type PersonRow,
  personInputSchema,
} from "./domain/persons";
import {
  listPreferentialSchedule,
  type PreferentialRow,
  preferentialKindLabel,
} from "./domain/preferential-schedule";
import {
  type CommitteeRoleInput,
  committeeRoleInputSchema,
  createCommitteeRole,
  getRole,
  listRoles,
  updateCommitteeRole,
} from "./domain/roles";
import {
  createSegment,
  findPeopleByFilter,
  getSegment,
  listAllSegments,
  listSegments,
  type SegmentInput,
  type SegmentRow,
  segmentInputSchema,
  updateSegment,
} from "./domain/segments";
import {
  createTag,
  getTag,
  listAllTags,
  listTags,
  type TagInput,
  type TagRow,
  tagInputSchema,
  updateTag,
} from "./domain/tags";

// Recursos del admin kit (ADR-017).

const [committeesPlural, committeeSingular] = tList("T-261");
const [activeLabel, inactiveLabel, onTrialLabel] = tList("T-287");
const [trialStartLabel, trialEndLabel, deactivatedOnLabel] = tList("T-2259");

const statusOptions: FilterOption[] = [
  { value: "ACTIVE", label: activeLabel },
  { value: "INACTIVE", label: inactiveLabel },
  { value: "ON_TRIAL", label: onTrialLabel },
];

const committeeStatusCells: Record<CommitteeRow["status"], { text: string; badge: Badge }> = {
  ACTIVE: { text: activeLabel, badge: "amarillo" },
  INACTIVE: { text: inactiveLabel, badge: "paper" },
  ON_TRIAL: { text: onTrialLabel, badge: "sky" },
};

const checkboxValue = (checked: boolean) => (checked ? "true" : "");

function logoOptions(): FilterOption[] {
  try {
    return readdirSync("public/logos/committees")
      .filter((file) => file.endsWith(".svg"))
      .map((file) => file.replace(/\.svg$/, ""))
      .sort()
      .map((key) => ({ value: key, label: key }));
  } catch {
    return [];
  }
}

const fields: FieldDefinition[] = [
  {
    name: "slug",
    label: t("T-272"),
    type: "text",
    required: true,
    lockedOnEdit: true,
    placeholder: "pixel",
  },
  { name: "name", label: t("T-273"), type: "text", required: true },
  {
    name: "status",
    label: t("T-274"),
    type: "select",
    required: true,
    options: statusOptions,
  },
  // Periodo de prueba y desactivación (Regl. art. 25 y 26; ADR-060).
  { name: "trialStartsOn", label: trialStartLabel, type: "date", help: t("T-2260") },
  { name: "trialEndsOn", label: trialEndLabel, type: "date" },
  { name: "deactivatedOn", label: deactivatedOnLabel, type: "date" },
  { name: "lifecycleReason", label: t("T-2332"), type: "textarea" },
  { name: "color", label: t("T-275"), type: "color" },
  { name: "logoKey", label: t("T-276"), type: "select", options: logoOptions() },
  { name: "presentation", label: t("T-277"), type: "textarea", textVariant: "code" },
  { name: "contactUrl", label: t("T-278"), type: "url" },
  {
    name: "publicationStatus",
    label: t("T-279"),
    type: "select",
    required: true,
    options: publicationOptions,
  },
];

export const committeesResource: ResourceDefinition<CommitteeRow, CommitteeInput> = {
  key: "comites",
  names: { plural: committeesPlural, singular: committeeSingular },
  basePath: "/admin/comites",
  rowLinks: [
    {
      key: "permanence",
      label: t("T-110"),
      href: (row) => `/admin/comites/${row.slug}/permanencia`,
      ariaLabel: (row) => t("T-818", { comité: row.name }),
    },
  ],
  columns: [
    {
      key: "name",
      label: t("T-273"),
      render: (row) => ({ text: row.name, href: `/admin/comites/${row.slug}` }),
    },
    { key: "slug", label: t("T-272"), render: (row) => row.slug },
    {
      key: "status",
      label: t("T-274"),
      render: (row) => committeeStatusCells[row.status],
    },
    {
      key: "publicationStatus",
      label: t("T-279"),
      render: (row) => publicationCell(row.publicationStatus),
    },
  ],
  filters: [
    {
      key: "status",
      label: t("T-274"),
      options: statusOptions,
    },
    {
      key: "publicationStatus",
      label: t("T-279"),
      options: publicationOptions,
    },
  ],
  schema: committeeInputSchema,
  fields,
  list: (params) =>
    listCommittees({
      q: params.q,
      status: params.filters.status,
      publicationStatus: params.filters.publicationStatus,
      page: params.page,
      pageSize: params.pageSize,
    }),
  get: getCommittee,
  toFormValues: (row) => ({
    slug: row.slug,
    name: row.name,
    status: row.status,
    trialStartsOn: row.trialStartsOn ?? "",
    trialEndsOn: row.trialEndsOn ?? "",
    deactivatedOn: row.deactivatedOn ?? "",
    color: row.color ?? "",
    logoKey: row.logoKey ?? "",
    presentation: row.presentation ?? "",
    contactUrl: row.contactUrl ?? "",
    publicationStatus: row.publicationStatus,
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createCommittee(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateCommittee(ctx, id, input)),
  personalData: false,
  exportRow: (row) => ({
    sigla: row.slug,
    nombre: row.name,
    estado: row.status,
    publicacion: row.publicationStatus,
    contacto: row.contactUrl,
  }),
};

// Personas: el kit lista, filtra, crea (alta manual de prospectos y externos) y exporta con step-up;
// editar y todo lo demás pasa por la Persona 360 (02-crm.md).

const [peoplePlural, personSingular] = tList("T-420");
const personFieldLabels = tList("T-427");
const [studentLabel, externalLabel] = tList("T-428");
const [stageFilterLabel, statusFilterLabel, committeeFilterLabel, segmentFilterLabel] =
  tList("T-508");

const STAGE_CODES = ["PROSPECT", "APPLICANT", "MEMBER", "ALUMNI"] as const;
export const STATUS_CODES = ["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"] as const;
const stageLabels: Readonly<Record<string, string>> = tLabels("T-429", STAGE_CODES);
const statusLabels: Readonly<Record<string, string>> = tLabels("T-381", STATUS_CODES);
const stageOptions = optionsOf<string>(STAGE_CODES, stageLabels);
const personStatusOptions = optionsOf<string>(STATUS_CODES, statusLabels);

export function stageLabel(stage: string): string {
  return stageLabels[stage] ?? stage;
}

export function statusLabel(status: string): string {
  return statusLabels[status] ?? status;
}

const stageBadges: Record<(typeof STAGE_CODES)[number], Badge> = {
  PROSPECT: "sky",
  APPLICANT: "sky",
  MEMBER: "amarillo",
  ALUMNI: "paper",
};

const statusBadges: Record<(typeof STATUS_CODES)[number], Badge> = {
  ACTIVE: "amarillo",
  ON_LEAVE: "sky",
  HONORARY: "azul",
  INACTIVE: "paper",
};

export function stageCell(stage: (typeof STAGE_CODES)[number]): { text: string; badge: Badge } {
  return { text: stageLabel(stage), badge: stageBadges[stage] };
}

export function statusCell(status: (typeof STATUS_CODES)[number]): { text: string; badge: Badge } {
  return { text: statusLabel(status), badge: statusBadges[status] };
}

const personFields: FieldDefinition[] = [
  { name: "firstName", label: personFieldLabels[0], type: "text", required: true },
  { name: "lastName", label: personFieldLabels[1], type: "text", required: true },
  { name: "email", label: personFieldLabels[2], type: "email", required: true },
  {
    name: "kind",
    label: personFieldLabels[7],
    type: "select",
    required: true,
    options: [
      { value: "STUDENT", label: studentLabel },
      { value: "EXTERNAL", label: externalLabel },
    ],
  },
  { name: "preferredName", label: personFieldLabels[3], type: "text" },
  { name: "phone", label: personFieldLabels[4], type: "text" },
  { name: "personalEmail", label: personFieldLabels[5], type: "email" },
  { name: "program", label: personFieldLabels[6], type: "text" },
  {
    name: "documentType",
    label: t("T-2010"),
    type: "select",
    options: DOCUMENT_TYPE_CODES.map((value) => ({ value, label: value })),
  },
  { name: "documentNumber", label: t("T-2011"), type: "text" },
  { name: "epikId", label: t("T-2012"), type: "text" },
  { name: "birthDate", label: t("T-2013"), type: "date" },
];

export const peopleResource: ResourceDefinition<PersonRow, PersonInput> = {
  key: "personas",
  names: { plural: peoplePlural, singular: personSingular },
  basePath: "/admin/personas",
  columns: [
    {
      key: "name",
      label: personFieldLabels[0],
      render: (row) => ({ text: row.fullName.trim(), href: `/admin/personas/${row.id}` }),
    },
    { key: "email", label: personFieldLabels[2], render: (row) => row.email },
    { key: "stage", label: personFieldLabels[8], render: (row) => stageCell(row.stage) },
    {
      key: "status",
      label: personFieldLabels[9],
      render: (row) => (row.membershipStatus ? statusCell(row.membershipStatus) : null),
    },
    { key: "committees", label: t("T-431"), render: (row) => row.committees.join(", ") || null },
    { key: "firstTerm", label: personFieldLabels[10], render: (row) => row.firstTermCode },
  ],
  filters: async () => [
    {
      key: "stage",
      label: stageFilterLabel,
      options: stageOptions,
    },
    {
      key: "status",
      label: statusFilterLabel,
      options: personStatusOptions,
    },
    {
      key: "committeeId",
      label: committeeFilterLabel,
      options: namedOptions(await listAllCommittees()),
    },
    {
      key: "segmento",
      label: segmentFilterLabel,
      options: namedOptions(await listAllSegments()),
    },
  ],
  schema: personInputSchema,
  fields: personFields,
  list: async (params) => {
    let personIds: string[] | undefined;
    if (params.filters.segmento) {
      const segment = await getSegment(params.filters.segmento);
      personIds = segment ? await findPeopleByFilter(segment.filter) : [];
    }
    return listPeople({
      q: params.q,
      stage: params.filters.stage,
      status: params.filters.status,
      committeeId: params.filters.committeeId,
      personIds,
      page: params.page,
      pageSize: params.pageSize,
    });
  },
  get: async (id) =>
    (await listPeople({ q: "", personIds: [id], page: 1, pageSize: 1 })).rows[0] ?? null,
  toFormValues: () => ({}),
  create: (actor, input) => runCommand(actor, (ctx) => createPerson(ctx, input)),
  personalData: true,
  exportRow: (row) => ({
    Nombre: row.firstName,
    Apellido: row.lastName,
    Correo: row.email,
    Comités: row.committees.join("; "),
    Estado: row.membershipStatus ? statusLabel(row.membershipStatus) : null,
    "Semestre de ingreso": row.firstTermCode,
    Etapa: stageLabel(row.stage),
    [t("T-2010")]: row.documentType,
    [t("T-2011")]: row.documentNumber,
    [t("T-2012")]: row.epikId,
    [t("T-2013")]: row.birthDate,
  }),
};

// Cargos de comité: catálogo editable (ADR-029, ADR-058).

const [rolesPlural, roleSingular] = tList("T-421");
const [
  codeLabel,
  roleNameLabel,
  isLeadershipLabel,
  requiredLabel,
  capabilitiesFieldLabel,
  sortOrderLabel,
] = tList("T-473");
const capabilityOptions = optionsOf(
  COMMITTEE_CAPABILITIES,
  tLabels("T-2179", COMMITTEE_CAPABILITIES),
);

function capabilityLabels(codes: string[]): string {
  return capabilityOptions
    .filter((option) => codes.includes(option.value))
    .map((option) => option.label)
    .join(" · ");
}

const [retiredLabel, replacementLabel] = tList("T-2209");

const roleFields: FieldDefinition[] = [
  { name: "code", label: codeLabel, type: "text", required: true, lockedOnEdit: true },
  { name: "label", label: roleNameLabel, type: "text", required: true },
  { name: "isLeadership", label: isLeadershipLabel, type: "checkbox" },
  { name: "required", label: requiredLabel, type: "checkbox", help: t("T-2180") },
  {
    name: "capabilities",
    label: capabilitiesFieldLabel,
    type: "multiselect",
    options: capabilityOptions,
  },
  { name: "sortOrder", label: sortOrderLabel, type: "number" },
  // ADR-060: un cargo retirado no se ofrece al nombrar y el roster lo traduce al reemplazo.
  { name: "retired", label: retiredLabel, type: "checkbox", help: t("T-2210") },
  { name: "replacedByCode", label: replacementLabel, type: "text" },
];

export const rolesResource: ResourceDefinition<CommitteeRoleRow, CommitteeRoleInput> = {
  key: "cargos",
  names: { plural: rolesPlural, singular: roleSingular },
  basePath: "/admin/cargos",
  columns: [
    { key: "code", label: codeLabel, render: (row) => row.code },
    { key: "label", label: roleNameLabel, render: (row) => row.label },
    {
      key: "isLeadership",
      label: isLeadershipLabel,
      render: (row) => (row.isLeadership ? { text: isLeadershipLabel, badge: "amarillo" } : null),
    },
    {
      key: "required",
      label: requiredLabel,
      render: (row) => (row.required ? { text: requiredLabel, badge: "naranja" } : null),
    },
    {
      key: "capabilities",
      label: capabilitiesFieldLabel,
      render: (row) => capabilityLabels(row.capabilities),
    },
    { key: "sortOrder", label: sortOrderLabel, render: (row) => row.sortOrder },
    {
      key: "retired",
      label: retiredLabel,
      render: (row) =>
        row.retired
          ? {
              text: row.replacedByCode ? `${retiredLabel} → ${row.replacedByCode}` : retiredLabel,
              badge: "paper",
            }
          : null,
    },
  ],
  schema: committeeRoleInputSchema,
  fields: roleFields,
  list: listRoles,
  get: getRole,
  toFormValues: (row) => ({
    code: row.code,
    label: row.label,
    isLeadership: checkboxValue(row.isLeadership),
    required: checkboxValue(row.required),
    capabilities: row.capabilities.join(MULTI_SEPARATOR),
    sortOrder: String(row.sortOrder),
    retired: checkboxValue(row.retired),
    replacedByCode: row.replacedByCode ?? "",
  }),
  create: (actor, input) => runCommand(actor, (ctx) => createCommitteeRole(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => updateCommitteeRole(ctx, id, input)),
  inlineEdit: { label: "label", sortOrder: "sortOrder" },
  personalData: false,
  exportRow: (row) => ({
    codigo: row.code,
    nombre: row.label,
    direccion: row.isLeadership ? "sí" : "no",
    obligatorio: row.required ? "sí" : "no",
    capacidades: capabilityLabels(row.capabilities),
    orden: row.sortOrder,
    retirado: row.retired ? "sí" : "no",
    reemplazo: row.replacedByCode ?? "",
  }),
};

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
      options: personStatusOptions,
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

// Horario preferencial (Regl. art. 73; ADR-060): exporte de solo lectura con datos personales.
const [
  preferentialPlural,
  preferentialSingular,
  preferentialNameLabel,
  preferentialScopeLabel,
  preferentialRoleLabel,
] = tList("T-2323");
const emptyInputSchema = z.object({});

export const preferentialScheduleResource: ResourceDefinition<
  PreferentialRow,
  z.infer<typeof emptyInputSchema>
> = {
  key: "horario-preferencial",
  names: { plural: preferentialPlural, singular: preferentialSingular },
  basePath: "/admin/horario-preferencial",
  columns: [
    { key: "name", label: preferentialNameLabel, render: (row) => row.name },
    {
      key: "kind",
      label: tList("T-2288")[0],
      render: (row) => preferentialKindLabel(row.kind),
    },
    { key: "scope", label: preferentialScopeLabel, render: (row) => row.scope },
    { key: "role", label: preferentialRoleLabel, render: (row) => row.roleLabel },
  ],
  filters: async () => [
    {
      key: "termId",
      label: tList("T-262")[1],
      options: termOptions(await listAllTerms()),
    },
  ],
  schema: emptyInputSchema,
  fields: [],
  list: async (params) => {
    const term = params.filters.termId
      ? (await listAllTerms()).find((item) => item.id === params.filters.termId)
      : await getCurrentTerm();
    if (!term) {
      return { rows: [], total: 0 };
    }
    const rows = await listPreferentialSchedule(term.id);
    return { rows, total: rows.length };
  },
  get: () => Promise.resolve(null),
  toFormValues: () => ({}),
  personalData: true,
  exportRow: (row) => ({
    nombre: row.name,
    correo: row.email,
    tipo: preferentialKindLabel(row.kind),
    ámbito: row.scope,
    cargo: row.roleLabel,
  }),
};

// Padrinos (ADR-185): ADMIN asigna a cada nuevo del semestre un veterano o un egresado con acceso.

const [
  mentorshipsPlural,
  mentorshipSingular,
  menteeLabel,
  mentorLabel,
  mentorshipTermLabel,
  removeMentorshipLabel,
] = tList("T-5017");

export const mentorshipsResource: ResourceDefinition<MentorshipRow, MentorshipInput> = {
  key: "padrinos",
  names: { plural: mentorshipsPlural, singular: mentorshipSingular },
  basePath: "/admin/personas/padrinos",
  columns: [
    { key: "mentee", label: menteeLabel, render: (row) => row.menteeName },
    { key: "mentor", label: mentorLabel, render: (row) => row.mentorName },
    { key: "term", label: mentorshipTermLabel, render: (row) => row.termCode },
  ],
  schema: mentorshipInputSchema,
  fields: async () => {
    const options = await listMentorshipOptions();
    return [
      {
        name: "menteeId",
        label: menteeLabel,
        type: "select",
        required: true,
        lockedOnEdit: true,
        options: options.mentees,
      },
      {
        name: "mentorId",
        label: mentorLabel,
        type: "select",
        required: true,
        options: options.mentors,
      },
    ];
  },
  list: listMentorships,
  get: getMentorship,
  toFormValues: (row) => ({ menteeId: row.menteeId, mentorId: row.mentorId }),
  create: (actor, input) => runCommand(actor, (ctx) => assignMentor(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => reassignMentor(ctx, id, input)),
  rowActions: [{ key: "remove", label: removeMentorshipLabel }],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "remove") await runCommand(actor, (ctx) => removeMentorship(ctx, id));
  },
  personalData: true,
  exportRow: (row) => ({
    ahijado: row.menteeName,
    padrino: row.mentorName,
    semestre: row.termCode,
  }),
};
