import "server-only";

import type { OwnDataLimit } from "@/shared/lib/own-data";
import type { OwnRecords } from "./records";

/** Los campos que salen en el archivo se nombran uno a uno: uno nuevo del dominio no se filtra. */
function pick<T, K extends keyof T>(row: T, ...keys: K[]) {
  return Object.fromEntries(keys.map((key) => [key, row[key]])) as Pick<T, K>;
}

function pickAll<T, K extends keyof T>(rows: T[], ...keys: K[]) {
  return rows.map((row) => pick(row, ...keys));
}

function uncapped(returned: number): OwnDataLimit {
  return { limit: null, returned, truncated: false };
}

/** El motivo de una entrega manual no sale: queda declarado en `REVIEW_REQUIRED`. */
function boosterOrigin(origin: OwnRecords["boosters"][number]["origin"]) {
  if (!origin) return null;
  if (origin.kind === "MANUAL") return { kind: origin.kind };
  return { kind: origin.kind, label: origin.label };
}

function ownDataBody(records: OwnRecords) {
  const { exportLimits: _limits, ...personData } = records.person;
  const { auditSubjects: _subjects, ...identityData } = records.identity;
  return {
    exportedAt: new Date().toISOString(),
    ...personData,
    ...records.comms.data,
    ...records.crm.data,
    ...records.forms.data,
    ...records.participation.data,
    ...records.permanence.data,
    ...identityData,
    ...records.media.data,
    ...records.availability.data,
    ...records.inventory.data,
    ...records.audit.data,
    sessions: pickAll(
      records.sessions,
      "id",
      "createdAt",
      "lastSeenAt",
      "expiresAt",
      "remembered",
      "userAgent",
      "ip",
    ),
    permissions: pickAll(records.permissions, "code", "committeeId"),
    wordleGames: pickAll(
      records.wordleGames,
      "id",
      "day",
      "termId",
      "status",
      "attempts",
      "points",
      "nextAvailableAt",
    ),
    game2048Runs: pickAll(
      records.game2048Runs,
      "id",
      "day",
      "status",
      "score",
      "maxTile",
      "moveCount",
      "points",
    ),
    colorRuns: records.colorRuns.map((run) => ({
      ...pick(run, "id", "day", "status", "round"),
      target: null,
      watchUntil: null,
      ...pick(run, "average", "points"),
      results: run.results.map((result) => ({
        ...pick(result, "round", "accuracy"),
        target: pick(result.target, "h", "s", "l"),
        answer: pick(result.answer, "h", "s", "l"),
      })),
    })),
    // Sudoku (ADR-078): dificultad, modo, estado y puntos; sin semilla, dadas ni solución.
    sudokuRuns: pickAll(
      records.sudokuRuns,
      "id",
      "day",
      "status",
      "difficulty",
      "assisted",
      "points",
    ),
    panalGames: pickAll(
      records.panalGames,
      "id",
      "day",
      "words",
      "score",
      "points",
      "awardedCheckpoints",
      "complete",
    ),
    gamerParticipations: pickAll(records.gamerParticipations, "termId", "day", "game"),
    presenceRecognitions: {
      seasons: records.presenceRecognitions.seasons.map((season) => ({
        ...pick(
          season,
          "termId",
          "recognitionAvailable",
          "launched",
          "currentStreak",
          "longestStreak",
          "weekStatus",
          "weekKey",
          "bonus",
          "nextBonus",
          "weekPauseReasons",
        ),
        weeks: pickAll(season.weeks, "weekKey", "status", "streak", "bonus", "pauseReasons"),
      })),
      bonuses: pickAll(
        records.presenceRecognitions.bonuses,
        "id",
        "termId",
        "weekKey",
        "version",
        "streakWeeks",
        "points",
        "createdAt",
      ),
    },
    // The Games (ADR-089, ADR-101): dónde está asignada la persona como operadora, líder de base
    // (jueza) o apoyo de una base (calificadora, veedora o VAR).
    competitionStaff: pickAll(records.competitionStaff, "competition", "role", "base", "createdAt"),
    // Gamificación (ADR-067): entregas sin `requestId` ni la posición correcta de la trivia;
    // archivos sin `objectKey` (dirección interna del bucket); premios y logros de la colección.
    challengeParticipations: pickAll(
      records.participations,
      "id",
      "challengeId",
      "status",
      "submittedAt",
      "answers",
      "score",
      "passed",
      "evidenceText",
      "decidedAt",
      "createdAt",
      "updatedAt",
    ),
    evidenceFiles: pickAll(
      records.evidenceFiles,
      "id",
      "participationId",
      "ordinal",
      "status",
      "byteSize",
      "createdAt",
    ),
    boosters: records.boosters.map((item) => ({
      ...pick(item, "id", "kind", "state", "expiresAt"),
      target: item.target ? pick(item.target, "kind", "id", "title", "href") : null,
      origin: boosterOrigin(item.origin),
    })),
    achievements: records.achievements.map((item) => ({
      id: item.id,
      badge: pick(item.badge, "code", "name", "family", "level"),
      ...pick(
        item,
        "unlockedAt",
        "termId",
        "historical",
        "seenAt",
        "featuredPosition",
        "revokedAt",
      ),
    })),
    rewards: pickAll(
      records.rewards,
      "source",
      "status",
      "basePoints",
      "extraPoints",
      "dayKey",
      "weekKey",
      "reservedAt",
      "decidedAt",
    ),
    carnet: records.carnet
      ? pick(records.carnet, "walletEpoch", "revision", "createdAt", "lastUsedAt")
      : null,
    walletPasses: pickAll(
      records.passes,
      "id",
      "platform",
      "externalId",
      "walletEpoch",
      "tokenRevision",
      "renderedTermId",
      "issuedAt",
      "lastIssuedAt",
      "lastRefreshedAt",
      "revokedAt",
    ),
    // Comunicaciones (ADR-038): preferencias y dispositivos, sin las claves del navegador.
    notificationPreferences: pick(
      records.preferences,
      "emailCampaigns",
      "pushAnnouncements",
      "pushPoints",
      "pushReminders",
      "pushWordle",
      "pushGamerStreak",
    ),
    pushSubscriptions: records.subscriptions.map((item) => ({
      id: item.id,
      service: new URL(item.endpoint).host,
      userAgent: item.userAgent,
      createdAt: item.createdAt,
      lastSeenAt: item.lastSeenAt,
    })),
  };
}

function collectionLimits(records: OwnRecords, body: object): Record<string, OwnDataLimit> {
  const { seasons, bonuses } = records.presenceRecognitions;
  return {
    ...Object.fromEntries(
      Object.entries(body)
        .filter(([, rows]) => Array.isArray(rows))
        .map(([key, rows]) => [key, uncapped(rows.length)]),
    ),
    ...records.person.exportLimits,
    ...records.comms.limits,
    ...records.crm.limits,
    ...records.forms.limits,
    ...records.participation.limits,
    ...records.permanence.limits,
    ...records.audit.limits,
    ...records.media.limits,
    ...records.availability.limits,
    ...records.inventory.limits,
    "consents.history": uncapped(records.person.consents.flatMap((state) => state.history).length),
    "presenceRecognitions.seasons": uncapped(seasons.length),
    "presenceRecognitions.bonuses": uncapped(bonuses.length),
  };
}

const REVIEW_REQUIRED = [
  "timeline.otherAuthors.summary",
  "timeline.otherAuthors.body",
  "timeline.metadata",
  "tasks.otherAuthors.title",
  "cards.title",
  "cards.fields",
  "events.reason",
  "probation.reason",
  "membership.leaveCondition.invalidHistory",
  "sanctions.cause",
  "sanctions.revokeReason",
  "requests.reason",
  "requests.unrecognizedPayload",
  "formSubmissions.unrecognizedAnswers",
  "internalCallEntries.note",
  "checkIns.reason",
  "pointEntries.reason",
  "assemblyRequirements.adjustedReason",
  "permanenceSnapshots.internalDetails",
  "permanenceDecisions.reason",
  "leaderScores.note",
  "manualCredits.reason",
  "permanenceBonuses.reason",
  "workGroupMemberships.note",
  "challengeParticipations.reason",
  "boosters.origin.reason",
  "auditHistory.before",
  "auditHistory.after",
  "inventoryIncidents.note",
  "inventoryIncidents.management",
];

const EXCLUDED = [
  "credentials",
  "accessTokens",
  "pushSubscriptions.endpointAndKeys",
  "messages.providerErrors",
  "pushDeliveries.errorAndDevice",
  "gameSolutionsAndSeeds",
  "bucketObjectKeys",
  "anonymousSurveyAnswers",
];

/** Las colecciones de donde salen las referencias del historial de auditoría. */
const AUDITED_COLLECTIONS = [
  "mediaFiles",
  "sanctions",
  "appointments",
  "timeline",
  "tasks",
  "requests",
  "recognitions",
  "onboarding",
  "cards",
  "checkIns",
  "pointEntries",
  "assemblyRequirements",
  "surveyInvitations",
  "permanenceDecisions",
  "leaderScores",
  "manualCredits",
  "permanenceBonuses",
  "workGroupMemberships",
];

/** Los topes y lo que requiere revisión quedan declarados en el propio archivo (ADR-143). */
function exportCoverage(collections: Record<string, OwnDataLimit>) {
  return {
    version: 1,
    collections,
    truncated: Object.values(collections).some((collection) => collection.truncated),
    reviewRequired: REVIEW_REQUIRED,
    excluded: EXCLUDED,
    scope: {
      formSubmissions: "linked-person-id",
      sessions: "unexpired",
      auditHistory: {
        references: "owned-entities-in-this-export-before-export-self",
        sourceCollectionsTruncated: AUDITED_COLLECTIONS.filter(
          (key) => collections[key]?.truncated,
        ),
        deletedEntities: "not-attributed",
        permanenceDecisions: "one-person-term-operation-includes-all-committees",
      },
      files: "metadata-only",
      consistency: "per-module-reads",
    },
  };
}

export function ownDataFile(records: OwnRecords) {
  const body = ownDataBody(records);
  return { ...body, exportCoverage: exportCoverage(collectionLimits(records, body)) };
}
