import { listEditionOptions } from "@/modules/events";
import { listSurveyFormOptions } from "@/modules/forms";
import { listAllCommittees, listCommitteesForSelection } from "@/modules/people";
import { labeledOptions, namedOptions, optionsOf } from "@/shared/admin-kit/options";
import type {
  FieldDefinition,
  FilterDefinition,
  ResourceDefinition,
} from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateRange, formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import { CHECK_IN_SOURCES, CHECK_IN_STATUSES } from "../domain/check-in-pure";
import {
  closeOccasionAs,
  createOccasionAs,
  openOccasionAs,
  updateOccasionAs,
} from "../domain/commands";
import { ASSEMBLY_KINDS, isShortNotice, OCCASION_CATEGORIES } from "../domain/occasion-pure";
import { getOccasion, listOccasions, type OccasionListRow } from "../domain/occasion-reads";
import { type OccasionInput, occasionInputSchema } from "../domain/occasions";
import { occasionApproval, sportScoreMode } from "../schema";
import {
  approvalLabels,
  assemblyLabels,
  categoryLabels,
  filterLabels,
  kindOptions,
  occasionKindLabel,
  occasionStatusCell,
  occasionsPlural,
  occasionsSingular,
  statusOptions,
  termFilter,
} from "./shared";

// Recurso del admin para las ocasiones (ADR-017, ADR-035): listado con filtros y acciones Abrir y
// Cerrar; la consola y el modo anfitrión son pantallas a medida.

const [openLabel, closeLabel, consoleLabel] = tList("T-569");

const occasionColumnLabels = tList("T-571");

const assemblyOptions = optionsOf(ASSEMBLY_KINDS, assemblyLabels);
const categoryOptions = optionsOf(OCCASION_CATEGORIES, categoryLabels);
const approvalOptions = optionsOf(occasionApproval.enumValues, approvalLabels);

/**
 * Las etiquetas de fuente (T-596) y de estado (T-597) que la consola en vivo recibe por props, por
 * valor. Son objetos llanos: React no deja pasar a un componente de cliente el `Record` sin
 * prototipo de `tLabels`, y la consola los lee con `labelsFromProps` (ADR-126).
 */
export function liveConsoleLabels(): {
  sources: Record<string, string>;
  statuses: Record<string, string>;
} {
  return {
    sources: { ...tLabels("T-596", CHECK_IN_SOURCES) },
    statuses: { ...tLabels("T-597", CHECK_IN_STATUSES) },
  };
}

/** Lo que vale una ocasión: sus puntos o que no da. */
export function occasionPointsText({ points }: { points: number }): string {
  return points > 0 ? t("T-529", { n: points }) : t("T-530");
}

async function occasionFilters(): Promise<FilterDefinition[]> {
  const [term, committees] = await Promise.all([termFilter(filterLabels[0]), listAllCommittees()]);
  return [
    term,
    { key: "kind", label: filterLabels[1], options: kindOptions },
    { key: "status", label: filterLabels[2], options: statusOptions },
    { key: "committeeId", label: filterLabels[3], options: namedOptions(committees) },
  ];
}

const scoreModeLabels = tLabels("T-5251", sportScoreMode.enumValues);
export const sportScoreModeOptions = optionsOf(sportScoreMode.enumValues, scoreModeLabels);

async function occasionFields(): Promise<FieldDefinition[]> {
  const [committees, editions, surveys] = await Promise.all([
    listCommitteesForSelection(),
    listEditionOptions(),
    listSurveyFormOptions(),
  ]);
  const labels = tList("T-563");
  const [sportLabel, opponentLabel, scoreModeLabel] = tList("T-5250");
  return [
    { name: "title", label: labels[0], type: "text", required: true },
    { name: "kind", label: labels[1], type: "select", required: true, options: kindOptions },
    { name: "assemblyKind", label: labels[2], type: "select", options: assemblyOptions },
    {
      name: "category",
      label: labels[3],
      type: "select",
      required: true,
      options: categoryOptions,
    },
    { name: "sport", label: sportLabel, type: "text", help: t("T-5257") },
    { name: "opponent", label: opponentLabel, type: "text" },
    {
      name: "scoreMode",
      label: scoreModeLabel,
      type: "select",
      options: sportScoreModeOptions,
    },
    { name: "newMembersOnly", label: labels[4], type: "checkbox" },
    {
      name: "description",
      label: labels[5],
      type: "textarea",
      textVariant: "code",
      rows: 8,
      help: t("T-337"),
    },
    { name: "location", label: labels[6], type: "text" },
    { name: "startsAt", label: labels[7], type: "datetime", required: true },
    { name: "endsAt", label: labels[8], type: "datetime" },
    { name: "checkInOpensAt", label: labels[9], type: "datetime", help: t("T-580") },
    { name: "checkInClosesAt", label: labels[10], type: "datetime" },
    { name: "points", label: labels[11], type: "number" },
    {
      name: "approval",
      label: labels[12],
      type: "select",
      required: true,
      options: approvalOptions,
    },
    { name: "requireRotatingCode", label: labels[13], type: "checkbox", help: t("T-581") },
    {
      name: "committeeId",
      label: labels[14],
      type: "select",
      emptyOption: t("T-582"),
      options: namedOptions(committees),
    },
    {
      name: "editionId",
      label: labels[15],
      type: "select",
      emptyOption: t("T-583"),
      options: labeledOptions(editions),
    },
    {
      name: "surveyFormId",
      label: t("T-1158"),
      type: "select",
      emptyOption: t("T-1159"),
      help: t("T-1160"),
      options: labeledOptions(surveys),
    },
  ];
}

export const occasionsResource: ResourceDefinition<OccasionListRow, OccasionInput> = {
  key: "ocasiones",
  names: { plural: occasionsPlural, singular: occasionsSingular },
  basePath: "/admin/ocasiones",
  columns: [
    { key: "title", label: occasionColumnLabels[0], render: (row) => row.title },
    {
      key: "kind",
      label: occasionColumnLabels[1],
      render: (row) =>
        row.kind === "ASSEMBLY" && isShortNotice(row.createdAt, row.startsAt)
          ? { text: `${occasionKindLabel(row)} · ${t("T-2319")}`, badge: "naranja" as const }
          : occasionKindLabel(row),
    },
    {
      key: "startsAt",
      label: occasionColumnLabels[2],
      render: (row) => formatDateTime(row.startsAt),
    },
    {
      key: "window",
      label: occasionColumnLabels[3],
      render: (row) => formatDateRange(row.checkInOpensAt, row.checkInClosesAt),
    },
    { key: "points", label: occasionColumnLabels[4], render: (row) => row.points },
    {
      key: "status",
      label: occasionColumnLabels[5],
      render: (row) => occasionStatusCell(row.status),
    },
    { key: "approvedCount", label: occasionColumnLabels[6], render: (row) => row.approvedCount },
    {
      key: "console",
      label: consoleLabel,
      render: (row) => ({ text: consoleLabel, href: `/admin/ocasiones/${row.id}` }),
    },
  ],
  filters: occasionFilters,
  schema: occasionInputSchema,
  fields: occasionFields,
  list: (params) =>
    listOccasions({
      ...params,
      termId: params.filters.termId,
      kind: params.filters.kind,
      status: params.filters.status,
      committeeId: params.filters.committeeId,
    }),
  get: getOccasion,
  toFormValues: (row) => ({
    title: row.title,
    kind: row.kind,
    assemblyKind: row.assemblyKind ?? "",
    category: row.category,
    sport: row.sport ?? "",
    opponent: row.opponent ?? "",
    scoreMode: row.scoreMode,
    newMembersOnly: row.newMembersOnly ? "on" : "",
    description: row.description,
    location: row.location,
    startsAt: utcToBogotaInput(row.startsAt),
    endsAt: row.endsAt ? utcToBogotaInput(row.endsAt) : "",
    checkInOpensAt: utcToBogotaInput(row.checkInOpensAt),
    checkInClosesAt: utcToBogotaInput(row.checkInClosesAt),
    points: String(row.points),
    approval: row.approval,
    requireRotatingCode: row.requireRotatingCode ? "on" : "",
    committeeId: row.committeeId ?? "",
    editionId: row.editionId ?? "",
    surveyFormId: row.surveyFormId ?? "",
  }),
  create: createOccasionAs,
  update: (actor, id, input) =>
    updateOccasionAs(actor, id, {
      ...input,
      sport: input.sport ?? "",
      opponent: input.opponent ?? "",
      scoreMode: input.scoreMode ?? "points",
    }),
  rowActions: [
    { key: "open", label: openLabel, applies: (row) => row.status === "DRAFT" },
    { key: "close", label: closeLabel, applies: (row) => row.status === "OPEN" },
  ],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "open") {
      // El kit exige ADMIN antes de llegar acá (src/app/admin/_kit/actions.ts).
      await openOccasionAs(actor, id, { isAdmin: true });
    } else if (actionKey === "close") {
      await closeOccasionAs(actor, id);
    }
  },
  personalData: false,
  exportRow: (row) => ({
    titulo: row.title,
    tipo: occasionKindLabel(row),
    estado: row.status,
    empieza: row.startsAt.toISOString(),
    termina: row.endsAt ? row.endsAt.toISOString() : null,
    abre_registro: row.checkInOpensAt.toISOString(),
    cierra_registro: row.checkInClosesAt.toISOString(),
    puntos: row.points,
    aprobacion: row.approval,
    codigo_rotativo: row.requireRotatingCode ? "si" : "no",
    solo_nuevos: row.newMembersOnly ? "si" : "no",
    registrados: row.approvedCount,
    enlace: `/a/${row.publicId}`,
  }),
};
