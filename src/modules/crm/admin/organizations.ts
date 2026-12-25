import { runCommand } from "@/db/tx";
import { optionsOf } from "@/shared/admin-kit/options";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import {
  createOrganization,
  getOrganization,
  listOrganizations,
  ORGANIZATION_KINDS,
  type OrganizationInput,
  type OrganizationListRow,
  organizationInputSchema,
  updateOrganization,
} from "../domain/organizations";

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
