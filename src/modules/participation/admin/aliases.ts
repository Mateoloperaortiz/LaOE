import { z } from "zod";
import { runCommand } from "@/db/tx";
import { createAlias, getAlias, type LegacyAliasRow, listAliases } from "@/modules/system";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { getOccasionsByIds, listOccasions } from "../domain/occasion-reads";

// Alias legados (ADR-018): vive aquí porque el destino es una ocasión.

const [aliasesPlural, aliasesSingular] = tList("T-658");
const aliasColumns = tList("T-659");

const aliasInputSchema = z.object({
  path: z.string().trim().min(3).max(60),
  targetId: z.string().trim().min(1),
});

type AliasInput = z.infer<typeof aliasInputSchema>;

interface AliasRow extends LegacyAliasRow {
  occasionTitle: string;
}

async function aliasRows(rows: LegacyAliasRow[]): Promise<AliasRow[]> {
  const occasions = await getOccasionsByIds(rows.map((row) => row.targetId));
  return rows.map((row) => ({ ...row, occasionTitle: occasions.get(row.targetId)?.title ?? "" }));
}

export const aliasesResource: ResourceDefinition<AliasRow, AliasInput> = {
  key: "alias",
  names: { plural: aliasesPlural, singular: aliasesSingular },
  basePath: "/admin/sistema/alias",
  columns: [
    { key: "path", label: aliasColumns[0], render: (row) => row.path },
    {
      key: "occasion",
      label: aliasColumns[1],
      render: (row) => ({ text: row.occasionTitle, href: `/admin/ocasiones/${row.targetId}` }),
    },
    {
      key: "createdAt",
      label: aliasColumns[2],
      render: (row) => formatDateTime(row.createdAt),
    },
  ],
  schema: aliasInputSchema,
  fields: async () => {
    const occasions = await listOccasions({ q: "", page: 1, pageSize: 200 });
    return [
      {
        name: "path",
        label: aliasColumns[0],
        type: "text",
        required: true,
        placeholder: "/asamblea/abcdefghjk",
      },
      {
        name: "targetId",
        label: aliasColumns[1],
        type: "select",
        required: true,
        options: occasions.rows.map((row) => ({ value: row.id, label: row.title })),
      },
    ];
  },
  list: async (params) => {
    const result = await listAliases(params);
    return { total: result.total, rows: await aliasRows(result.rows) };
  },
  get: async (id) => {
    const row = await getAlias(id);
    return row ? ((await aliasRows([row]))[0] ?? null) : null;
  },
  toFormValues: (row) => ({ path: row.path, targetId: row.targetId }),
  create: (actor, input) => runCommand(actor, (ctx) => createAlias(ctx, input)),
  personalData: false,
  exportRow: (row) => ({
    ruta: row.path,
    ocasion: row.occasionTitle,
    creado: row.createdAt.toISOString(),
  }),
};
