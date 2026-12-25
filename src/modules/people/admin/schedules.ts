import { z } from "zod";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";
import { termOptions } from "@/shared/admin-kit/options";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";
import {
  listPreferentialSchedule,
  type PreferentialRow,
  preferentialKindLabel,
} from "../domain/preferential-schedule";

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
