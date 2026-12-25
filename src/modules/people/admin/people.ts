import { runCommand } from "@/db/tx";
import { namedOptions } from "@/shared/admin-kit/options";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { membershipStatusLabel } from "../domain/access-pure";
import { listAllCommittees } from "../domain/committees";
import { DOCUMENT_TYPE_CODES } from "../domain/person-pure";
import {
  createPerson,
  listPeople,
  type PersonInput,
  type PersonRow,
  personInputSchema,
} from "../domain/persons";
import { findPeopleByFilter, getSegment, listAllSegments } from "../domain/segments";
import {
  membershipStatusCell,
  membershipStatusOptions,
  stageCell,
  stageLabel,
  stageOptions,
} from "./labels";

// Personas: el kit lista, filtra, crea (alta manual de prospectos y externos) y exporta con step-up;
// editar y todo lo demás pasa por la Persona 360 (02-crm.md).

const [peoplePlural, personSingular] = tList("T-420");
const personFieldLabels = tList("T-427");
const [studentLabel, externalLabel] = tList("T-428");
const [stageFilterLabel, statusFilterLabel, committeeFilterLabel, segmentFilterLabel] =
  tList("T-508");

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
      render: (row) => (row.membershipStatus ? membershipStatusCell(row.membershipStatus) : null),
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
      options: membershipStatusOptions,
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
    Estado: row.membershipStatus ? membershipStatusLabel(row.membershipStatus) : null,
    "Semestre de ingreso": row.firstTermCode,
    Etapa: stageLabel(row.stage),
    [t("T-2010")]: row.documentType,
    [t("T-2011")]: row.documentNumber,
    [t("T-2012")]: row.epikId,
    [t("T-2013")]: row.birthDate,
  }),
};
