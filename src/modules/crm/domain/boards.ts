import { asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listEditionOptions } from "@/modules/events";
import { getPeopleByIds } from "@/modules/people";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { card, pipeline, pipelineStage } from "../schema";
import { organizationNames } from "./organizations";
import { listStages } from "./pipelines";
import type { PipelineKind } from "./pipelines-pure";

// Tarjetas (02-crm.md, ADR-037): una persona o una organización avanzando por un pipeline.

export type CardRecord = typeof card.$inferSelect;

export interface CardView extends CardRecord {
  subjectName: string;
  subjectHref: string;
  editionName: string | null;
  ownerName: string | null;
  pipelineName: string;
  pipelineKind: PipelineKind;
  stageName: string;
  stageIsWon: boolean;
  stageIsLost: boolean;
}

export interface BoardColumn {
  id: string;
  name: string;
  sortOrder: number;
  isWon: boolean;
  isLost: boolean;
  cards: CardView[];
}

function subjectOf(
  row: CardRecord,
  people: Awaited<ReturnType<typeof getPeopleByIds>>,
  organizations: Map<string, string>,
): Pick<CardView, "subjectName" | "subjectHref"> {
  if (row.personId) {
    return {
      subjectName: people.get(row.personId)?.fullName ?? "",
      subjectHref: `/admin/personas/${row.personId}`,
    };
  }
  return {
    subjectName: organizations.get(row.organizationId ?? "") ?? "",
    subjectHref: `/admin/organizaciones/${row.organizationId}`,
  };
}

async function toCardViews(rows: CardRecord[]): Promise<CardView[]> {
  if (rows.length === 0) {
    return [];
  }
  const db = getDb();
  const [people, organizations, pipelines, stages, editions] = await Promise.all([
    getPeopleByIds(rows.flatMap((row) => [row.personId, row.ownerId])),
    organizationNames(uniqueIds(rows.map((row) => row.organizationId))),
    db
      .select()
      .from(pipeline)
      .where(inArray(pipeline.id, uniqueIds(rows.map((row) => row.pipelineId)))),
    db
      .select()
      .from(pipelineStage)
      .where(inArray(pipelineStage.id, uniqueIds(rows.map((row) => row.stageId)))),
    rows.some((row) => row.editionId) ? listEditionOptions() : [],
  ]);
  const pipelineById = new Map(pipelines.map((row) => [row.id, row]));
  const stageById = new Map(stages.map((row) => [row.id, row]));
  const editionById = new Map(editions.map((row) => [row.id, row.label]));
  return rows.map((row) => {
    const stage = stageById.get(row.stageId);
    const pipelineRow = pipelineById.get(row.pipelineId);
    return {
      ...row,
      ...subjectOf(row, people, organizations),
      editionName: row.editionId ? (editionById.get(row.editionId) ?? null) : null,
      ownerName: row.ownerId ? (people.get(row.ownerId)?.fullName ?? null) : null,
      pipelineName: pipelineRow?.name ?? "",
      pipelineKind: pipelineRow?.kind ?? "CUSTOM",
      stageName: stage?.name ?? "",
      stageIsWon: stage?.isWon ?? false,
      stageIsLost: stage?.isLost ?? false,
    };
  });
}

/** El tablero completo: etapas en orden con sus tarjetas, primero la que más lleva en su etapa. */
export async function getBoard(pipelineId: string): Promise<BoardColumn[]> {
  const [stages, rows] = await Promise.all([
    listStages(pipelineId),
    getDb()
      .select()
      .from(card)
      .where(eq(card.pipelineId, pipelineId))
      .orderBy(asc(card.enteredStageAt)),
  ]);
  const cards = await toCardViews(rows);
  return stages.map((stage) => ({
    id: stage.id,
    name: stage.name,
    sortOrder: stage.sortOrder,
    isWon: stage.isWon,
    isLost: stage.isLost,
    cards: cards.filter((item) => item.stageId === stage.id),
  }));
}

export async function getCard(id: string): Promise<CardView | null> {
  const rows = await getDb().select().from(card).where(eq(card.id, id)).limit(1);
  return (await toCardViews(rows))[0] ?? null;
}

export async function listCardsByPerson(personId: string): Promise<CardView[]> {
  const rows = await getDb()
    .select()
    .from(card)
    .where(eq(card.personId, personId))
    .orderBy(desc(card.createdAt));
  return toCardViews(rows);
}

export async function listCardsByOrganization(organizationId: string): Promise<CardView[]> {
  const rows = await getDb()
    .select()
    .from(card)
    .where(eq(card.organizationId, organizationId))
    .orderBy(desc(card.createdAt));
  return toCardViews(rows);
}

export interface BoardSummary {
  pipelineId: string;
  name: string;
  kind: string;
  stages: Array<{ name: string; open: number }>;
}

/** Tarjetas abiertas por pipeline y etapa (tablero del admin). */
export async function listBoardSummaries(): Promise<BoardSummary[]> {
  const db = getDb();
  const [pipelines, stages, rows] = await Promise.all([
    db.select().from(pipeline).where(eq(pipeline.isArchived, false)).orderBy(asc(pipeline.name)),
    db.select().from(pipelineStage).orderBy(asc(pipelineStage.sortOrder)),
    db.select({ stageId: card.stageId }).from(card).where(isNull(card.closedAt)),
  ]);
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.stageId, (counts.get(row.stageId) ?? 0) + 1);
  }
  return pipelines.map((pipelineRow) => ({
    pipelineId: pipelineRow.id,
    name: pipelineRow.name,
    kind: pipelineRow.kind,
    stages: stages
      .filter((stage) => stage.pipelineId === pipelineRow.id && isOpenStage(stage))
      .map((stage) => ({ name: stage.name, open: counts.get(stage.id) ?? 0 })),
  }));
}

export const isOpenStage = (stage: { isWon: boolean; isLost: boolean }) =>
  !stage.isWon && !stage.isLost;
