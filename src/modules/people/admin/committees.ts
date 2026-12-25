import { readdirSync } from "node:fs";
import { runCommand } from "@/db/tx";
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
import { t, tList } from "@/shared/copy";
import {
  type CommitteeInput,
  type CommitteeRow,
  type CommitteeStatus,
  committeeInputSchema,
  createCommittee,
  getCommittee,
  listCommittees,
  updateCommittee,
} from "../domain/committees";

const [committeesPlural, committeeSingular] = tList("T-261");
const [activeLabel, inactiveLabel, onTrialLabel] = tList("T-287");
const [trialStartLabel, trialEndLabel, deactivatedOnLabel] = tList("T-2259");

const statusOptions: FilterOption[] = [
  { value: "ACTIVE", label: activeLabel },
  { value: "INACTIVE", label: inactiveLabel },
  { value: "ON_TRIAL", label: onTrialLabel },
];

const committeeStatusCells: Record<CommitteeStatus, { text: string; badge: Badge }> = {
  ACTIVE: { text: activeLabel, badge: "amarillo" },
  INACTIVE: { text: inactiveLabel, badge: "paper" },
  ON_TRIAL: { text: onTrialLabel, badge: "sky" },
};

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
