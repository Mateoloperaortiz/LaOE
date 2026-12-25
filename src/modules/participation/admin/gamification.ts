import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";
import {
  type AchievementExportRow,
  type ChallengeParticipationExportRow,
  listAchievementsForExport,
  listParticipationsForExport,
} from "../domain/exports";
import { type Empty, readOnly, termFilter } from "./shared";

export const challengeParticipationsResource: ResourceDefinition<
  ChallengeParticipationExportRow,
  Empty
> = {
  key: "retos",
  names: {
    plural: tList("T-2574")[0],
    singular: tList("T-2404")[1],
  },
  basePath: "/admin/gamificacion/retos",
  columns: [
    { key: "challengeTitle", label: tList("T-2570")[0], render: (row) => row.challengeTitle },
  ],
  filters: async () => [await termFilter(tList("T-2565")[0])],
  list: (params) =>
    listParticipationsForExport({
      ...params,
      termId: params.filters.termId,
      challengeId: params.filters.challengeId,
    }),
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    reto: row.challengeTitle,
    formato: row.kind,
    semestre: row.termCode,
    persona: row.personName,
    correo: row.email,
    estado: row.status,
    enviado: row.submittedAt.toISOString(),
    base: row.base,
    extra: row.extra,
    booster: row.boosterKind,
    decidido: row.decidedAt ? row.decidedAt.toISOString() : null,
  }),
};

const achievementColumns = tList("T-2571");

export const achievementsResource: ResourceDefinition<AchievementExportRow, Empty> = {
  key: "insignias",
  names: {
    plural: tList("T-2404")[4],
    singular: tList("T-2404")[4],
  },
  basePath: "/admin/gamificacion/insignias",
  columns: [
    {
      key: "badgeName",
      label: achievementColumns[2],
      render: (row) => `${row.badgeName} · ${row.level}`,
    },
  ],
  filters: async () => [await termFilter(tList("T-2565")[0])],
  list: (params) =>
    listAchievementsForExport({
      ...params,
      termId: params.filters.termId,
    }),
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    persona: row.personName,
    correo: row.email,
    insignia: row.badgeName,
    nivel: row.level,
    desbloqueada: row.unlockedAt.toISOString(),
    historica: row.historical ? "si" : "no",
    revocada: row.revokedAt ? row.revokedAt.toISOString() : null,
  }),
};
