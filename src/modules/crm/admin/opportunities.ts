import { runCommand } from "@/db/tx";
import { namedOptions, optionsOf } from "@/shared/admin-kit/options";
import { statusOptions as publicationOptions } from "@/shared/admin-kit/publication";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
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
} from "../domain/opportunities";
import { listOrganizationOptions } from "../domain/organizations";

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
