import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { importJob, importJobStatus } from "../schema";

// Importaciones (03-modelo-de-datos.md): el archivo del roster con su vista previa, estado y resumen.

export type ImportJobRow = typeof importJob.$inferSelect;
type ImportJobStatus = ImportJobRow["status"];
export const IMPORT_JOB_STATUSES = importJobStatus.enumValues;

/**
 * Los tipos de trabajo que existen: el roster (`people`) y las asistencias de GH Points
 * (`scripts/lib/ghpoints-db.ts`). Con su tipo se crea un trabajo y con su tipo se toma (ADR-116).
 */
const IMPORT_JOB_TYPES = ["ROSTER", "GHPOINTS_ATTENDANCE"] as const;
export type ImportJobType = (typeof IMPORT_JOB_TYPES)[number];

interface CreateImportJobInput {
  type: ImportJobType;
  filename: string;
  fileKey: string | null;
  termId: string | null;
  mapping: Record<string, unknown>;
  payload: Record<string, unknown>;
  summary: Record<string, unknown>;
}

export async function createImportJob(
  ctx: CommandContext,
  input: CreateImportJobInput,
): Promise<{ id: string }> {
  const row = await writtenRow(
    ctx.tx
      .insert(importJob)
      .values({ ...input, createdById: ctx.actor.personId })
      .returning({ id: importJob.id }),
  );
  await ctx.audit({
    action: "import.created",
    entityType: "import_job",
    entityId: row.id,
    after: {
      type: input.type,
      filename: input.filename,
      termId: input.termId,
      summary: input.summary,
    },
  });
  return row;
}

export async function getImportJob(id: string): Promise<ImportJobRow | null> {
  const [row] = await getDb().select().from(importJob).where(eq(importJob.id, id)).limit(1);
  return row ?? null;
}

export async function listImportJobs(limit = 50): Promise<ImportJobRow[]> {
  return getDb().select().from(importJob).orderBy(desc(importJob.createdAt)).limit(limit);
}

/**
 * Toma un trabajo del tipo y en el estado que su operación exige: bloquea la fila hasta el commit,
 * así que una segunda llamada espera y lee lo que dejó la primera. Un trabajo de otro tipo no se
 * toma ni se bloquea: para quien llama no existe.
 */
async function takeImportJob(
  ctx: CommandContext,
  id: string,
  type: ImportJobType,
  status: ImportJobStatus,
  rejection: string,
): Promise<ImportJobRow> {
  // Sin un tipo que se reconozca no se busca: nunca cae en «el trabajo de cualquier tipo».
  if (!IMPORT_JOB_TYPES.includes(type)) {
    throw new DomainError(t("T-032"));
  }
  const row = await requireRow(
    ctx.tx
      .select()
      .from(importJob)
      .where(and(eq(importJob.id, id), eq(importJob.type, type)))
      .for("update"),
  );
  if (row.status !== status) {
    throw new DomainError(rejection);
  }
  return row;
}

/**
 * Toma un trabajo en `PREVIEW` (ADR-113): por acá empieza quien lo saca de la vista previa o le
 * cambia las columnas.
 */
export async function takeImportJobInPreview(
  ctx: CommandContext,
  id: string,
  type: ImportJobType,
): Promise<ImportJobRow> {
  return takeImportJob(ctx, id, type, "PREVIEW", t("T-3210"));
}

/**
 * Toma un trabajo `APPLIED` (ADR-114): por acá empieza quien completa el resumen que dejó la
 * aplicación.
 */
export async function takeImportJobApplied(
  ctx: CommandContext,
  id: string,
  type: ImportJobType,
): Promise<ImportJobRow> {
  return takeImportJob(ctx, id, type, "APPLIED", t("T-3212"));
}

interface ImportJobPatch {
  status?: ImportJobStatus;
  mapping?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  summary?: Record<string, unknown>;
  appliedAt?: Date | null;
}

export async function updateImportJob(
  ctx: CommandContext,
  id: string,
  patch: ImportJobPatch,
): Promise<void> {
  await ctx.tx.update(importJob).set(patch).where(eq(importJob.id, id));
  await ctx.audit({
    action: "import.updated",
    entityType: "import_job",
    entityId: id,
    after: { status: patch.status ?? null, summary: patch.summary ?? null },
  });
}
