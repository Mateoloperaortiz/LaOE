import { getDb } from "@/db/client";
import { getPeopleByIds, listActiveMemberRefs, personContactOf } from "@/modules/people";
import { termCodesById } from "@/modules/terms";
import { optionsOf } from "@/shared/admin-kit/options";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { getTermStanding } from "../domain/closing";
import { rankGamerFromMembers } from "../domain/gamer";
import { type LedgerListRow, listLedger } from "../domain/ledger";
import { POINT_ENTRY_KINDS } from "../domain/ledger-pure";
import { type Board, peopleBoards } from "../domain/rankings";
import type { GamerRankingMetric } from "../gamer-types";
import { type Empty, exportTerm, filterLabels, readOnly, termFilter } from "./shared";

const [ledgerPlural, ledgerSingular] = tList("T-663");
const ledgerKindLabels = tLabels("T-085", POINT_ENTRY_KINDS);

interface LedgerExportRow extends LedgerListRow {
  personName: string;
  email: string;
  termCode: string;
}

export const ledgerResource: ResourceDefinition<LedgerExportRow, Empty> = {
  key: "ledger",
  names: { plural: ledgerPlural, singular: ledgerSingular },
  basePath: "/admin/ledger",
  columns: [{ key: "reason", label: tList("T-623")[5], render: (row) => row.reason }],
  filters: async () => [
    await termFilter(filterLabels[0]),
    { key: "personId", label: tList("T-624")[0], options: [] },
    {
      key: "kind",
      label: tList("T-624")[2],
      options: optionsOf(POINT_ENTRY_KINDS, ledgerKindLabels),
    },
  ],
  list: async (params) => {
    const [result, termCodeById] = await Promise.all([
      listLedger({
        ...params,
        personId: params.filters.personId,
        termId: params.filters.termId,
        kind: params.filters.kind,
      }),
      termCodesById(),
    ]);
    const people = await getPeopleByIds(result.rows.map((row) => row.personId));
    return {
      total: result.total,
      rows: result.rows.map((row) => ({
        ...row,
        ...personContactOf(people, row.personId),
        termCode: termCodeById.get(row.termId) ?? "",
      })),
    };
  },
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    fecha: row.createdAt.toISOString(),
    nombre: row.personName,
    correo: row.email,
    semestre: row.termCode,
    movimiento: ledgerKindLabels[row.kind] ?? row.kind,
    competencia: row.account === "GH" ? t("T-080") : t("T-3400"),
    puntos: row.points,
    motivo: row.reason,
    revertida: row.reversedById ? "si" : "no",
  }),
};

const [rankingsPlural, rankingsSingular] = tList("T-664");
const [newMembersTab, veteransTab] = tList("T-083");

interface RankingExportRow {
  id: string;
  rank: number;
  board: Board;
  name: string;
  firstTermCode: string;
  total: number;
}

export const rankingsResource: ResourceDefinition<RankingExportRow, Empty> = {
  key: "rankings",
  names: { plural: rankingsPlural, singular: rankingsSingular },
  basePath: "/admin/rankings",
  columns: [{ key: "name", label: tList("T-636")[1], render: (row) => row.name }],
  filters: async () => [
    await termFilter(filterLabels[0]),
    {
      key: "board",
      label: tList("T-083").join(" · "),
      options: [
        { value: "NEW", label: newMembersTab },
        { value: "VETERAN", label: veteransTab },
      ],
    },
  ],
  list: async (params) => {
    const { term, terms } = await exportTerm(params.filters.termId);
    if (!term) {
      return { rows: [], total: 0 };
    }
    const termCodeById = new Map(terms.map((item) => [item.id, item.code]));
    const boards: Board[] =
      params.filters.board === "NEW" || params.filters.board === "VETERAN"
        ? [params.filters.board]
        : ["NEW", "VETERAN"];
    const rows: RankingExportRow[] = [];
    // Los activos se leen una vez para los tableros que se pidan (ADR-123).
    const people = peopleBoards(term.id);
    for (const board of boards) {
      for (const item of await people.rank(board)) {
        rows.push({
          id: `${board}-${item.row.personId}`,
          rank: item.rank,
          board,
          name: item.row.anonymized ? t("T-223") : item.row.name,
          firstTermCode: termCodeById.get(item.row.firstTermId) ?? "",
          total: item.total,
        });
      }
    }
    return { rows, total: rows.length };
  },
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    puesto: row.rank,
    tablero: row.board === "NEW" ? newMembersTab : veteransTab,
    nombre: row.name,
    semestre_de_ingreso: row.firstTermCode,
    puntos: row.total,
  }),
};

interface GamerRankingExportRow {
  id: string;
  rank: number;
  name: string;
  participations: number;
  activeDays: number;
  points: number | null;
  rankingMetric: GamerRankingMetric | null;
  termCode: string;
}

/** Exporte del premio Más gamer. */
export const gamerRankingsResource: ResourceDefinition<GamerRankingExportRow, Empty> = {
  key: "gamer-rankings",
  names: { plural: t("T-3425"), singular: t("T-3400") },
  basePath: "/admin/gamer-rankings",
  columns: [{ key: "name", label: t("T-3428"), render: (row) => row.name }],
  filters: async () => [await termFilter(filterLabels[0])],
  list: async (params) => {
    const { term } = await exportTerm(params.filters.termId);
    if (!term) return { rows: [], total: 0 };
    const standing = term.pointsClosedAt ? await getTermStanding(term.id) : null;
    const frozen = standing?.stats.gamerRankingMetric ? standing.topGamer : [];
    const ranking = term.pointsClosedAt
      ? frozen
      : await rankGamerFromMembers(
          getDb(),
          term.id,
          await listActiveMemberRefs({ includeHonorary: true }),
        );
    const rows = ranking.map((item) => ({
      id: item.personId,
      rank: item.rank,
      name: "anonymized" in item && item.anonymized ? t("T-223") : item.name,
      participations: item.participations,
      activeDays: item.activeDays,
      points: standing && standing.stats.gamerRankingMetric !== "POINTS" ? null : item.points,
      rankingMetric: standing ? standing.stats.gamerRankingMetric : ("POINTS" as const),
      termCode: term.code,
    }));
    return { rows, total: rows.length };
  },
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    semestre: row.termCode,
    puesto: row.rank,
    nombre: row.name,
    puntos_gamer: row.points,
    criterio: row.rankingMetric,
    participaciones: row.participations,
    dias_activos: row.activeDays,
  }),
};
