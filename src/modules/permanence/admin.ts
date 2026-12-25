import { z } from "zod";
import { listEditionOptions } from "@/modules/events";
import { findMembersByEmails } from "@/modules/people";
import { listAllTerms } from "@/modules/terms";
import { labeledOptions, optionsOf, termOptions } from "@/shared/admin-kit/options";
import type { FieldDefinition, ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { type BoardExportRow, boardExportRows, boardIndicators } from "./domain/board";
import {
  COMPLIANCE_FILTERS,
  type ComplianceRow,
  listComplianceForExport,
} from "./domain/compliance";
import { type GroupListRow, getGroup, getGroupDetail, listGroups } from "./domain/group-reads";
import { createGroupAs, type GroupInput, groupInputSchema, updateGroupAs } from "./domain/groups";
import { WORK_GROUP_KINDS } from "./domain/params";
import { COMPLIANCE_STATES } from "./domain/snapshot-pure";

// Recursos del kit de permanencia (ADR-017, ADR-036): el exporte de cumplimiento con datos
// personales (step-up), los grupos de trabajo y el exporte agregado de la junta (ADMIN o BOARD).

const emptySchema = z.object({});
type Empty = z.infer<typeof emptySchema>;

const termFilter = async () => ({
  key: "termId",
  label: tList("T-570")[0],
  options: termOptions(await listAllTerms()),
});

const CONDITIONS = ["ACTIVE", "NEW", "PROBATION", "TRANSFER"] as const;

function stateLabel(state: ComplianceRow["state"]): string {
  return state ? (tLabels("T-791", COMPLIANCE_STATES)[state] ?? state) : tList("T-789")[5];
}

function conditionLabel(condition: ComplianceRow["condition"]): string {
  return condition ? (tLabels("T-792", CONDITIONS)[condition] ?? condition) : "";
}

const [title] = tList("T-788");

export const complianceResource: ResourceDefinition<ComplianceRow, Empty> = {
  key: "permanencia",
  names: { plural: title, singular: title },
  basePath: "/admin/permanencia/cumplimiento",
  columns: [{ key: "personName", label: tList("T-790")[0], render: (row) => row.personName }],
  filters: async () => [
    await termFilter(),
    {
      key: "filtro",
      label: tList("T-789")[0],
      options: optionsOf(COMPLIANCE_FILTERS, tLabels("T-789", COMPLIANCE_FILTERS)),
    },
  ],
  schema: emptySchema,
  fields: [],
  list: (params) =>
    listComplianceForExport({
      q: params.q,
      termId: params.filters.termId,
      filter: params.filters.filtro,
      page: params.page,
      pageSize: params.pageSize,
    }),
  get: () => Promise.resolve(null),
  toFormValues: () => ({}),
  personalData: true,
  exportRow: (row) => {
    const [
      firstNameHeader,
      lastNameHeader,
      emailHeader,
      conditionHeader,
      committeeHeader,
      generalTotalHeader,
      committeeTotalHeader,
      totalHeader,
      thresholdHeader,
      stateHeader,
      mandatoryHeader,
    ] = tList("T-836");
    const [firstName, ...rest] = row.personName.split(" ");
    return {
      [firstNameHeader]: firstName ?? "",
      [lastNameHeader]: rest.join(" "),
      [emailHeader]: row.email,
      [conditionHeader]: conditionLabel(row.condition),
      [committeeHeader]: row.committeeName,
      [generalTotalHeader]: row.generalTotal,
      [committeeTotalHeader]: row.committeeTotal,
      [totalHeader]: row.total,
      [thresholdHeader]: row.threshold,
      [stateHeader]: stateLabel(row.state),
      [mandatoryHeader]: `${row.mandatoryAttended} de ${row.mandatoryTotal}`,
    };
  },
};

// ── Grupos de trabajo ───────────────────────────────────────────────────────────────

const [groupsPlural, groupsSingular] = tList("T-742");
const groupFieldLabels = tList("T-743");
const groupColumnLabels = tList("T-744");
const groupFilterLabels = tList("T-745");
const groupKindLabels = tLabels("T-725", WORK_GROUP_KINDS);

const kindOptions = optionsOf(WORK_GROUP_KINDS, groupKindLabels);

/** Lo que llega del formulario del kit: el líder viene por correo y se resuelve al guardar. */
const groupFormSchema = z.object({
  termId: z.string().min(1),
  kind: z.enum(WORK_GROUP_KINDS),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().toUpperCase().max(20).default(""),
  editionId: z.string().default(""),
  leaderEmail: z.string().trim().toLowerCase().default(""),
});
type GroupForm = z.infer<typeof groupFormSchema>;

async function toGroupInput({ leaderEmail, ...group }: GroupForm): Promise<GroupInput> {
  let leaderPersonId: string | undefined;
  if (leaderEmail) {
    const found = await findMembersByEmails([leaderEmail]);
    const leader = found.get(leaderEmail);
    if (!leader) {
      throw new DomainError(t("T-032"), "leaderEmail");
    }
    leaderPersonId = leader.id;
  }
  return groupInputSchema.parse({ ...group, leaderPersonId });
}

async function groupFields(): Promise<FieldDefinition[]> {
  const [terms, editions] = await Promise.all([listAllTerms(), listEditionOptions()]);
  return [
    {
      name: "termId",
      label: groupFieldLabels[0],
      type: "select",
      required: true,
      lockedOnEdit: true,
      options: termOptions(terms),
    },
    {
      name: "kind",
      label: groupFieldLabels[1],
      type: "select",
      required: true,
      options: kindOptions,
    },
    { name: "name", label: groupFieldLabels[2], type: "text", required: true },
    { name: "code", label: groupFieldLabels[3], type: "text" },
    {
      name: "editionId",
      label: groupFieldLabels[4],
      type: "select",
      emptyOption: t("T-583"),
      options: labeledOptions(editions),
    },
    { name: "leaderEmail", label: groupFieldLabels[6], type: "email", emptyOption: t("T-840") },
  ];
}

export const workGroupsResource: ResourceDefinition<GroupListRow, GroupForm> = {
  key: "grupos",
  names: { plural: groupsPlural, singular: groupsSingular },
  basePath: "/admin/permanencia/grupos",
  columns: [
    {
      key: "name",
      label: groupColumnLabels[0],
      render: (row) => ({ text: row.name, href: `/admin/permanencia/grupos/${row.id}` }),
    },
    {
      key: "kind",
      label: groupColumnLabels[1],
      render: (row) => groupKindLabels[row.kind] ?? row.kind,
    },
    { key: "code", label: groupColumnLabels[2], render: (row) => row.code },
    {
      key: "leader",
      label: groupColumnLabels[3],
      render: (row) => row.leaderName || t("T-757"),
    },
    { key: "members", label: groupColumnLabels[4], render: (row) => row.members },
    { key: "evaluators", label: groupColumnLabels[5], render: (row) => row.evaluators },
    { key: "pending", label: groupColumnLabels[6], render: (row) => row.pending },
  ],
  filters: async () => [
    { key: "termId", label: groupFilterLabels[0], options: termOptions(await listAllTerms()) },
    { key: "kind", label: groupFilterLabels[1], options: kindOptions },
  ],
  schema: groupFormSchema,
  fields: groupFields,
  list: (params) =>
    listGroups({
      q: params.q,
      termId: params.filters.termId,
      kind: params.filters.kind,
      page: params.page,
      pageSize: params.pageSize,
    }),
  get: async (id) => {
    const detail = await getGroupDetail(id);
    if (!detail) {
      return null;
    }
    const live = detail.members.filter((member) => member.leftAt === null);
    return {
      ...detail.group,
      leaderName: detail.leaderName,
      members: live.length,
      evaluators: detail.evaluators.length,
      pending: live.filter((member) => member.evaluation === "PENDING").length,
    };
  },
  toFormValues: (row) => ({
    termId: row.termId,
    kind: row.kind,
    name: row.name,
    code: row.code ?? "",
    editionId: row.editionId ?? "",
    leaderEmail: "",
  }),
  create: async (actor, input) => createGroupAs(actor, await toGroupInput(input)),
  update: async (actor, id, input) => {
    const parsed = await toGroupInput(input);
    const current = await getGroup(id);
    await updateGroupAs(actor, id, {
      ...parsed,
      leaderPersonId: parsed.leaderPersonId ?? current?.leaderPersonId ?? undefined,
    });
  },
  // El CSV lleva el nombre de quien lidera el grupo.
  personalData: true,
  exportRow: (row) => ({
    nombre: row.name,
    tipo: groupKindLabels[row.kind] ?? row.kind,
    codigo: row.code ?? "",
    lider: row.leaderName,
    miembros: row.members,
    evaluadores: row.evaluators,
    pendientes: row.pending,
  }),
};

// ── Junta ───────────────────────────────────────────────────────────────────────────

const [boardTitle] = tList("T-821");
const boardHeaders = tList("T-837");

/** Solo sirve al exporte `/api/export/junta`: formato largo, sin personas, sin step-up. */
export const boardResource: ResourceDefinition<BoardExportRow, Empty> = {
  key: "junta",
  names: { plural: boardTitle, singular: boardTitle },
  basePath: "/admin/junta",
  columns: [
    { key: "indicator", label: boardHeaders[0], render: (row) => row.indicator },
    { key: "value", label: boardHeaders[3], render: (row) => String(row.value) },
  ],
  filters: async () => [await termFilter()],
  schema: emptySchema,
  fields: [],
  list: async (params) => {
    const termId = params.filters.termId ?? (await listAllTerms())[0]?.id;
    const data = termId ? await boardIndicators(termId) : null;
    const all = data ? boardExportRows(data) : [];
    // La ruta del exporte pide una página del tamaño del tope: la lista la respeta y dice cuántas
    // filas hay, para que el archivo avise del recorte igual que la pantalla (ADR-121).
    const from = (params.page - 1) * params.pageSize;
    return { rows: all.slice(from, from + params.pageSize), total: all.length };
  },
  get: () => Promise.resolve(null),
  toFormValues: () => ({}),
  access: "ADMIN_OR_BOARD",
  personalData: false,
  exportRow: (row) => ({
    [boardHeaders[0]]: row.indicator,
    [boardHeaders[1]]: row.committee,
    [boardHeaders[2]]: row.term,
    [boardHeaders[3]]: row.value,
  }),
};
