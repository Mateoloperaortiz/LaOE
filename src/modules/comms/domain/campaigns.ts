import { and, asc, count, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, runCommand, type Tx } from "@/db/tx";
import { campaignStart } from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";
import {
  findPeopleByFilter,
  getPeopleByIds,
  getSegment,
  listAllSegments,
  listLiveConsentHolders,
  listMailingRefs,
} from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { campaign, campaignRecipient, emailTemplate } from "../schema";
import { listPreferencesFor } from "./preferences";
import { listTemplateOptions } from "./templates";
import { campaignEligibility, type SkipReason } from "./templates-pure";

// Campañas (ADR-038): una plantilla a un segmento. El arranque y el envío por lotes viven en
// `campaign-batch.ts`.

export type CampaignRow = typeof campaign.$inferSelect;
type CampaignStatus = CampaignRow["status"];

export const CAMPAIGN_STATUSES = ["DRAFT", "SCHEDULED", "SENDING", "SENT", "CANCELLED"] as const;
export const RECIPIENT_STATUSES = ["PENDING", "SENT", "FAILED", "SKIPPED"] as const;
export const SKIP_REASONS = [
  "NO_EMAIL",
  "OPTED_OUT",
  "NO_CONSENT",
  "CANCELLED",
  "ANONYMIZED",
] as const;

export const campaignInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  templateId: z.string().trim().min(1),
  segmentId: z.string().trim().min(1),
});

export type CampaignInput = z.infer<typeof campaignInputSchema>;

export interface CampaignListRow extends CampaignRow {
  templateName: string;
  segmentName: string;
}

export async function listCampaigns(params: {
  q: string;
  status?: string | undefined;
  page: number;
  pageSize: number;
}): Promise<{ rows: CampaignListRow[]; total: number }> {
  const conditions = [];
  if (params.q) {
    conditions.push(ilike(campaign.name, `%${params.q}%`));
  }
  if (params.status && (CAMPAIGN_STATUSES as readonly string[]).includes(params.status)) {
    conditions.push(eq(campaign.status, params.status as CampaignStatus));
  }
  const where = and(...conditions);
  const db = getDb();
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(campaign)
      .where(where)
      .orderBy(desc(campaign.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize),
    db.select({ n: count() }).from(campaign).where(where),
  ]);
  return { rows: await withNames(rows), total: total?.n ?? 0 };
}

async function withNames(rows: CampaignRow[]): Promise<CampaignListRow[]> {
  if (rows.length === 0) {
    return [];
  }
  const [templates, segments] = await Promise.all([listTemplateOptions(), listAllSegments()]);
  const templateNames = new Map(templates.map((item) => [item.id, item.name]));
  const segmentNames = new Map(segments.map((item) => [item.id, item.name]));
  return rows.map((row) => ({
    ...row,
    templateName: templateNames.get(row.templateId) ?? "",
    segmentName: segmentNames.get(row.segmentId) ?? "",
  }));
}

export async function getCampaign(id: string): Promise<CampaignListRow | null> {
  const [row] = await getDb().select().from(campaign).where(eq(campaign.id, id)).limit(1);
  if (!row) {
    return null;
  }
  const [named] = await withNames([row]);
  return named ?? null;
}

export async function listCampaignOptions(): Promise<Array<{ id: string; name: string }>> {
  return getDb()
    .select({ id: campaign.id, name: campaign.name })
    .from(campaign)
    .orderBy(desc(campaign.createdAt));
}

/** Programadas o en curso, para el tablero del admin. */
export async function listActiveCampaigns(limit = 6): Promise<CampaignListRow[]> {
  const rows = await getDb()
    .select()
    .from(campaign)
    .where(inArray(campaign.status, ["SCHEDULED", "SENDING"]))
    .orderBy(asc(campaign.scheduledAt))
    .limit(limit);
  return withNames(rows);
}

async function assertReferences(ctx: CommandContext, input: CampaignInput): Promise<void> {
  const [template] = await ctx.tx
    .select({ id: emailTemplate.id })
    .from(emailTemplate)
    .where(eq(emailTemplate.id, input.templateId));
  if (!template) {
    throw new DomainError(t("T-032"), "templateId");
  }
  if (!(await getSegment(input.segmentId))) {
    throw new DomainError(t("T-032"), "segmentId");
  }
}

export async function createCampaign(
  ctx: CommandContext,
  input: CampaignInput,
): Promise<{ id: string }> {
  await assertReferences(ctx, input);
  const [row] = await ctx.tx
    .insert(campaign)
    .values({ ...input, createdById: ctx.actor.personId })
    .returning({ id: campaign.id });
  if (!row) {
    throw new Error("No se pudo crear la campaña");
  }
  await ctx.audit({
    action: "campaign.created",
    entityType: "campaign",
    entityId: row.id,
    after: input,
  });
  return row;
}

/** Con `FOR UPDATE`: el candado que toman primero los comandos del admin, la cancelación y el lote. */
export async function lockCampaignRow(tx: Tx, id: string): Promise<CampaignRow | undefined> {
  const [row] = await tx.select().from(campaign).where(eq(campaign.id, id)).for("update");
  return row;
}

async function lockCampaign(ctx: CommandContext, id: string): Promise<CampaignRow> {
  const row = await lockCampaignRow(ctx.tx, id);
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  return row;
}

export async function updateCampaign(
  ctx: CommandContext,
  id: string,
  input: CampaignInput,
): Promise<void> {
  const before = await lockCampaign(ctx, id);
  if (before.status !== "DRAFT") {
    throw new DomainError(t("T-1137"));
  }
  await assertReferences(ctx, input);
  await ctx.tx.update(campaign).set(input).where(eq(campaign.id, id));
  await ctx.audit({
    action: "campaign.updated",
    entityType: "campaign",
    entityId: id,
    before: { name: before.name, templateId: before.templateId, segmentId: before.segmentId },
    after: input,
  });
}

/** Programa el envío (ADMIN con step-up en la acción de la página): una fecha pasada equivale a ahora. */
async function scheduleCampaign(
  ctx: CommandContext,
  id: string,
  at: Date,
  now = new Date(),
): Promise<void> {
  const before = await lockCampaign(ctx, id);
  if (before.status !== "DRAFT" && before.status !== "SCHEDULED") {
    throw new DomainError(t("T-1137"));
  }
  const scheduledAt = at.getTime() < now.getTime() ? now : at;
  await ctx.tx
    .update(campaign)
    .set({ status: "SCHEDULED", scheduledAt })
    .where(eq(campaign.id, id));
  await ctx.audit({
    action: "campaign.scheduled",
    entityType: "campaign",
    entityId: id,
    before: { status: before.status, scheduledAt: before.scheduledAt?.toISOString() ?? null },
    after: { status: "SCHEDULED", scheduledAt: scheduledAt.toISOString() },
  });
  if (scheduledAt.getTime() <= now.getTime()) {
    await ctx.emit(
      eventOf(
        campaignStart,
        { campaignId: id, actorId: ctx.actor.personId },
        { dedupeKey: `campaign-start:${id}` },
      ),
    );
  }
}

/**
 * Deja omitido todo lo pendiente, lo tenga reclamado un lote o no. El correo que iba en vuelo lo
 * anota el lote cuando el proveedor responde.
 */
async function cancelCampaign(ctx: CommandContext, id: string, now = new Date()): Promise<void> {
  const before = await lockCampaign(ctx, id);
  if (before.status !== "SCHEDULED" && before.status !== "SENDING") {
    throw new DomainError(t("T-1137"));
  }
  const skipped = await ctx.tx
    .update(campaignRecipient)
    .set({ status: "SKIPPED", skipReason: "CANCELLED" })
    .where(and(eq(campaignRecipient.campaignId, id), eq(campaignRecipient.status, "PENDING")))
    .returning({ id: campaignRecipient.id });
  await ctx.tx
    .update(campaign)
    .set({
      status: "CANCELLED",
      finishedAt: now,
      skippedCount: sql`${campaign.skippedCount} + ${skipped.length}`,
    })
    .where(eq(campaign.id, id));
  await ctx.audit({
    action: "campaign.cancelled",
    entityType: "campaign",
    entityId: id,
    before: { status: before.status },
    after: { status: "CANCELLED", skipped: skipped.length },
  });
}

export function createCampaignAs(actor: Actor, input: CampaignInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createCampaign(ctx, input));
}

export function updateCampaignAs(actor: Actor, id: string, input: CampaignInput): Promise<void> {
  return runCommand(actor, (ctx) => updateCampaign(ctx, id, input));
}

export function scheduleCampaignAs(actor: Actor, id: string, at: Date): Promise<void> {
  return runCommand(actor, (ctx) => scheduleCampaign(ctx, id, at));
}

export function cancelCampaignAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, (ctx) => cancelCampaign(ctx, id));
}

// Audiencia: quién recibiría hoy y por qué no.

interface AudienceEstimate {
  segment: number;
  eligible: number;
  noEmail: number;
  optedOut: number;
  noConsent: number;
}

interface ResolvedRecipient {
  personId: string;
  eligibility: ReturnType<typeof campaignEligibility>;
}

export async function resolveAudience(segmentId: string): Promise<ResolvedRecipient[]> {
  const segment = await getSegment(segmentId);
  if (!segment) {
    return [];
  }
  const ids = await findPeopleByFilter(segment.filter);
  const [refs, prefs, consents] = await Promise.all([
    listMailingRefs(ids),
    listPreferencesFor(ids),
    listLiveConsentHolders(ids, "COMMUNICATIONS"),
  ]);
  return ids.flatMap((personId) => {
    const ref = refs.get(personId);
    if (!ref || ref.anonymized) {
      return [];
    }
    return {
      personId,
      eligibility: campaignEligibility({
        ...ref,
        emailCampaigns: prefs.get(personId)?.emailCampaigns ?? true,
        hasCommunicationsConsent: consents.has(personId),
      }),
    };
  });
}

export async function estimateAudience(segmentId: string): Promise<AudienceEstimate> {
  const resolved = await resolveAudience(segmentId);
  const skippedBy = (reason: SkipReason) =>
    resolved.filter(({ eligibility }) => !eligibility.ok && eligibility.reason === reason).length;
  return {
    segment: resolved.length,
    eligible: resolved.filter(({ eligibility }) => eligibility.ok).length,
    noEmail: skippedBy("NO_EMAIL"),
    optedOut: skippedBy("OPTED_OUT"),
    noConsent: skippedBy("NO_CONSENT"),
  };
}

// Destinatarios para el detalle.

type RecipientView = typeof campaignRecipient.$inferSelect & {
  personName: string;
  email: string;
};

export async function listRecipients(
  campaignId: string,
  limit = 200,
): Promise<{ rows: RecipientView[]; total: number }> {
  const db = getDb();
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(campaignRecipient)
      .where(eq(campaignRecipient.campaignId, campaignId))
      .orderBy(asc(campaignRecipient.createdAt))
      .limit(limit),
    db
      .select({ n: count() })
      .from(campaignRecipient)
      .where(eq(campaignRecipient.campaignId, campaignId)),
  ]);
  const people = await getPeopleByIds(rows.map((row) => row.personId));
  return {
    rows: rows.map((row) => ({
      ...row,
      personName: people.get(row.personId)?.fullName.trim() ?? "",
      email: people.get(row.personId)?.email ?? "",
    })),
    total: total?.n ?? 0,
  };
}
