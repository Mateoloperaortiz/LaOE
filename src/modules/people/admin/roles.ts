import { runCommand } from "@/db/tx";
import { optionsOf } from "@/shared/admin-kit/options";
import {
  type FieldDefinition,
  MULTI_SEPARATOR,
  type ResourceDefinition,
} from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { COMMITTEE_CAPABILITIES } from "../domain/capabilities";
import type { CommitteeRoleRow } from "../domain/committee-memberships";
import {
  type CommitteeRoleInput,
  committeeRoleInputSchema,
  createCommitteeRole,
  getRole,
  listRoles,
  updateCommitteeRole,
} from "../domain/roles";

const checkboxValue = (checked: boolean) => (checked ? "true" : "");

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
