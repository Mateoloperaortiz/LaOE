import { campaignsResource, messagesResource, templatesResource } from "@/modules/comms/admin";
import { announcementsResource, pagesResource } from "@/modules/content/admin";
import {
  callsResource,
  opportunitiesResource,
  organizationsResource,
  pipelinesResource,
  tasksResource,
} from "@/modules/crm/admin";
import { editionsResource, eventsResource } from "@/modules/events/admin";
import { budgetsResource } from "@/modules/finance/admin";
import { countRegistrationsByEdition } from "@/modules/forms";
import { formsResource, registrationsResource, submissionsResource } from "@/modules/forms/admin";
import { permissionsResource } from "@/modules/identity/admin";
import {
  achievementsResource,
  aliasesResource,
  assembliesResource,
  challengeParticipationsResource,
  checkInsResource,
  collectiveGoalsResource,
  gamerRankingsResource,
  ledgerResource,
  occasionsResource,
  rankingsResource,
  rewardClaimsResource,
  thresholdRewardsResource,
} from "@/modules/participation/admin";
import { listCommitteesForSelection } from "@/modules/people";
import {
  committeesResource,
  mentorshipsResource,
  peopleResource,
  preferentialScheduleResource,
  rolesResource,
  segmentsResource,
  tagsResource,
} from "@/modules/people/admin";
import { boardResource, complianceResource, workGroupsResource } from "@/modules/permanence/admin";
import { termsResource } from "@/modules/terms/admin";
import type { AnyResource } from "@/shared/admin-kit";
import { namedOptions } from "@/shared/admin-kit/options";
import { indexResources, type ResourceDefinition } from "@/shared/admin-kit/types";
import { t } from "@/shared/copy";
import { resourceFields } from "./resource-fields";

async function committeeOptions() {
  return namedOptions(await listCommitteesForSelection());
}

// La cartelera gana el comité de su cartelera interna (ADR-036): `content` no importa `people`, así que
// el selector de comités se compone aquí, en la capa de la app.
const announcementsWithCommitteeResource = {
  ...announcementsResource,
  fields: async () => [
    ...(await resourceFields(announcementsResource)),
    {
      name: "committeeId",
      label: t("T-838"),
      type: "select" as const,
      emptyOption: t("T-839"),
      options: await committeeOptions(),
    },
  ],
  toFormValues: (row: Parameters<typeof announcementsResource.toFormValues>[0]) => ({
    ...announcementsResource.toFormValues(row),
    committeeId: row.committeeId ?? "",
  }),
};

// Las ediciones ganan la columna de inscritos (ADR-037) y las opciones de sus comités organizadores
// (ADR-110): `events` no importa `forms` ni `people`, así que el conteo y el selector se componen aquí.
type EditionRowWithRegistrations = Parameters<typeof editionsResource.exportRow>[0] & {
  registrations: number;
};
export const editionsWithRegistrationsResource = {
  ...editionsResource,
  fields: async () => {
    const [fields, options] = await Promise.all([
      resourceFields(editionsResource),
      committeeOptions(),
    ]);
    return fields.map((field) => (field.name === "committeeIds" ? { ...field, options } : field));
  },
  columns: [
    ...editionsResource.columns,
    {
      key: "registrations",
      label: t("T-943"),
      render: (row: EditionRowWithRegistrations) => ({
        text: String(row.registrations),
        href: `/admin/eventos/${row.eventId}/ediciones/${row.id}/inscritos`,
      }),
    },
  ],
  // La puerta de la edición (ADR-187): quien opera lee la entrada propia de cada inscrito.
  rowLinks: [
    ...(editionsResource.rowLinks ?? []),
    {
      key: "puerta",
      label: t("T-5033"),
      href: (row: EditionRowWithRegistrations) =>
        `/admin/eventos/${row.eventId}/ediciones/${row.id}/entrada`,
    },
  ],
  list: async (params: Parameters<typeof editionsResource.list>[0]) => {
    const result = await editionsResource.list(params);
    const counts = await countRegistrationsByEdition(result.rows.map((row) => row.id));
    return {
      ...result,
      rows: result.rows.map((row) => ({ ...row, registrations: counts.get(row.id) ?? 0 })),
    };
  },
};

// Recursos administrables por clave (ADR-017). Cada módulo declara los suyos en su admin.ts.

/**
 * `ResourceDefinition` es invariante en su fila, así que guardar recursos distintos bajo un mismo tipo
 * exige un cast: vive solo aquí, y el compilador comprueba lo que entra (ADR-083).
 */
function erased<Row extends { id: string }, Input>(
  resource: ResourceDefinition<Row, Input>,
): AnyResource {
  return resource as unknown as AnyResource;
}

const registered: AnyResource[] = [
  erased(committeesResource),
  erased(peopleResource),
  erased(rolesResource),
  erased(tagsResource),
  erased(segmentsResource),
  erased(tasksResource),
  erased(organizationsResource),
  erased(pipelinesResource),
  erased(callsResource),
  erased(termsResource),
  erased(complianceResource),
  erased(workGroupsResource),
  erased(boardResource),
  erased(budgetsResource),
  erased(preferentialScheduleResource),
  erased(permissionsResource),
  erased(pagesResource),
  erased(announcementsWithCommitteeResource),
  erased(eventsResource),
  erased(editionsWithRegistrationsResource),
  erased(formsResource),
  erased(submissionsResource),
  erased(registrationsResource),
  erased(occasionsResource),
  erased(checkInsResource),
  erased(ledgerResource),
  erased(rankingsResource),
  erased(gamerRankingsResource),
  erased(assembliesResource),
  erased(aliasesResource),
  erased(challengeParticipationsResource),
  erased(achievementsResource),
  erased(messagesResource),
  erased(templatesResource),
  erased(campaignsResource),
  erased(collectiveGoalsResource),
  erased(thresholdRewardsResource),
  erased(rewardClaimsResource),
  erased(mentorshipsResource),
  erased(opportunitiesResource),
];

const resources = indexResources(registered);

export function getResource(key: string): AnyResource | null {
  return resources.get(key) ?? null;
}

/** Todos los recursos registrados: para lo que se comprueba sobre el registro entero. */
export function listResources(): readonly AnyResource[] {
  return registered;
}
