import { and, asc, count, eq, gt, inArray, isNull, lte, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor, Tx } from "@/db/tx";
import { getEnv } from "@/env";
import { listLiveConsentHolders, listMailingRefs } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { getCurrentTerm } from "@/modules/terms";
import { logger } from "@/shared/log";
import { campaign, campaignRecipient } from "../schema";
import { type CampaignRow, lockCampaignRow, resolveAudience } from "./campaigns";
import { recordInbox } from "./inbox";
import { ensureUnsubscribeToken } from "./preferences";
import { campaignRoom } from "./pure";
import {
  type CampaignDeferral,
  type CampaignEmail,
  type CampaignQuota,
  type CampaignReceipt,
  campaignQuota,
  campaignQuotaCut,
  markCampaignQuotaExhausted,
  recordedCampaignEmail,
  sendCampaignEmail,
  sentTodayVia,
} from "./send";
import { getTemplate, loadCommitteeIndex, renderEmail, valuesFor } from "./templates";
import { type SendSkipReason, sendEligibility } from "./templates-pure";

// El envío de las campañas (ADR-038, ADR-115). Al arrancar se congela la audiencia en
// `campaign_recipient`; después cada lote reclama, envía sin transacción abierta y marca a cada
// destinatario en la suya. Todo lo que escribe sobre una campaña toma primero su fila.

/** Congela la audiencia de una campaña programada y la pasa a SENDING. Idempotente por campaña. */
async function startCampaign(id: string, now = new Date()): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`campaign:${id}`}))`);
    const row = await lockCampaignRow(tx, id);
    if (row?.status !== "SCHEDULED") {
      return false;
    }
    const resolved = await resolveAudience(row.segmentId);
    if (resolved.length > 0) {
      await tx
        .insert(campaignRecipient)
        .values(
          resolved.map((item) => ({
            campaignId: id,
            personId: item.personId,
            status: item.eligibility.ok ? ("PENDING" as const) : ("SKIPPED" as const),
            skipReason: item.eligibility.ok ? null : item.eligibility.reason,
          })),
        )
        .onConflictDoNothing();
    }
    const skipped = resolved.filter((item) => !item.eligibility.ok).length;
    await tx
      .update(campaign)
      .set({
        status: "SENDING",
        startedAt: now,
        totalCount: resolved.length,
        skippedCount: skipped,
        ...(resolved.length === skipped ? { finishedAt: now, status: "SENT" as const } : {}),
      })
      .where(eq(campaign.id, id));
    return true;
  });
}

/** Arranca las programadas vencidas. */
export async function startDueCampaigns(now = new Date()): Promise<number> {
  const due = await getDb()
    .select({ id: campaign.id })
    .from(campaign)
    .where(and(eq(campaign.status, "SCHEDULED"), lte(campaign.scheduledAt, now)));
  let started = 0;
  for (const row of due) {
    if (await startCampaign(row.id, now)) {
      started += 1;
    }
  }
  return started;
}

interface BatchItem {
  recipientId: string;
  campaignId: string;
  personId: string;
}

/**
 * Más de lo que el poller espera a un handler (`JOBS_HANDLER_TIMEOUT_MS`). No detiene a un lote que
 * sigue vivo: si pasa de este plazo, otro reclama lo que le faltaba, `holdsClaim` impide que el
 * viejo lo mande y el correo que tenía en vuelo puede repetirse.
 */
const CLAIM_LEASE_MS = 15 * 60_000;

const claimCutoff = (now: Date): Date => new Date(now.getTime() - CLAIM_LEASE_MS);
const claimIsLive = (now: Date): SQL => gt(campaignRecipient.claimedAt, claimCutoff(now));
const claimHasLapsed = (now: Date): SQL => lte(campaignRecipient.claimedAt, claimCutoff(now));

/** El candado bajo el que se cuenta el cupo del día y se reclama contra él. */
const QUOTA_LOCK = "campaigns:quota";

/** Lo que un lote puede reclamar hoy contra el cupo. */
interface QuotaRoom {
  /** Reclamos vencidos que puede retomar: ya tenían su reserva y no gastan cupo aparte. */
  retake: number;
  /** Destinatarios sin reclamo que puede tomar: lo que queda después de todas las reservas. */
  fresh: number;
}

/** Destinatarios reclamados y sin resultado de las campañas en curso, según la condición del reclamo. */
export async function countClaimed(db: Executor, claim: SQL): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(campaignRecipient)
    .where(
      and(
        eq(campaignRecipient.status, "PENDING"),
        claim,
        inArray(
          campaignRecipient.campaignId,
          db.select({ id: campaign.id }).from(campaign).where(eq(campaign.status, "SENDING")),
        ),
      ),
    );
  return row?.n ?? 0;
}

/**
 * Toma el candado del cupo, que dura lo que la transacción del reclamo: así se cuenta y se reclama de
 * a un lote. Un reclamo vencido sigue reservado hasta que otro lote lo retoma, porque el que lo dejó
 * puede seguir vivo y mandarlo.
 */
async function quotaRoom(tx: Tx, quota: CampaignQuota, now: Date): Promise<QuotaRoom> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${QUOTA_LOCK}))`);
  const sent = await sentTodayVia(quota.provider, now, tx);
  const retake = campaignRoom(quota.ceiling, sent, await countClaimed(tx, claimIsLive(now)));
  return { retake, fresh: Math.max(0, retake - (await countClaimed(tx, claimHasLapsed(now)))) };
}

/**
 * Reclama hasta `limit` destinatarios en una transacción corta; la hora del lote identifica el
 * reclamo. Primero retoma lo vencido, que ya tenía su lugar en el cupo, y después lo que nadie
 * reclamó. Si no reclama a nadie, cierra la campaña que ya no tiene pendientes (ADR-116).
 */
async function claimRecipients(
  campaignId: string,
  limit: number,
  now: Date,
  quota: CampaignQuota | null,
): Promise<BatchItem[]> {
  return getDb().transaction(async (tx) => {
    const row = await lockCampaignRow(tx, campaignId);
    if (row?.status !== "SENDING") {
      return [];
    }
    if (limit <= 0) {
      await closeIfDrained(tx, row, now);
      return [];
    }
    const room = quota ? await quotaRoom(tx, quota, now) : { retake: limit, fresh: limit };
    const claim = async (which: SQL, max: number): Promise<BatchItem[]> => {
      if (max <= 0) {
        return [];
      }
      const picked = tx
        .select({ id: campaignRecipient.id })
        .from(campaignRecipient)
        .where(
          and(
            eq(campaignRecipient.campaignId, campaignId),
            eq(campaignRecipient.status, "PENDING"),
            which,
          ),
        )
        .orderBy(asc(campaignRecipient.createdAt))
        .limit(max);
      return tx
        .update(campaignRecipient)
        .set({ claimedAt: now })
        .where(inArray(campaignRecipient.id, picked))
        .returning({
          recipientId: campaignRecipient.id,
          campaignId: campaignRecipient.campaignId,
          personId: campaignRecipient.personId,
        });
    };
    const retaken = await claim(claimHasLapsed(now), Math.min(limit, room.retake));
    const fresh = await claim(
      isNull(campaignRecipient.claimedAt),
      Math.min(limit - retaken.length, room.fresh),
    );
    if (retaken.length + fresh.length === 0) {
      await closeIfDrained(tx, row, now);
    }
    return [...retaken, ...fresh];
  });
}

/**
 * Recuenta desde los destinatarios y cierra la campaña en curso sin pendientes; a la cancelada la
 * recuenta sin tocarle el estado. Pide la fila de la campaña ya tomada: así dos lotes no recuentan a
 * la vez.
 */
async function refreshCounters(tx: Tx, row: CampaignRow, now: Date): Promise<void> {
  const rows = await tx
    .select({ status: campaignRecipient.status, n: count() })
    .from(campaignRecipient)
    .where(eq(campaignRecipient.campaignId, row.id))
    .groupBy(campaignRecipient.status);
  const by = (status: (typeof rows)[number]["status"]) =>
    rows.find((item) => item.status === status)?.n ?? 0;
  const closes = row.status === "SENDING" && by("PENDING") === 0;
  await tx
    .update(campaign)
    .set({
      sentCount: by("SENT"),
      failedCount: by("FAILED"),
      skippedCount: by("SKIPPED"),
      ...(closes ? { status: "SENT" as const, finishedAt: now } : {}),
    })
    .where(eq(campaign.id, row.id));
}

/** Pide la fila de la campaña ya tomada. */
async function closeIfDrained(tx: Tx, row: CampaignRow, now: Date): Promise<void> {
  const [pending] = await tx
    .select({ id: campaignRecipient.id })
    .from(campaignRecipient)
    .where(and(eq(campaignRecipient.campaignId, row.id), eq(campaignRecipient.status, "PENDING")))
    .limit(1);
  if (!pending) {
    await refreshCounters(tx, row, now);
  }
}

/** Falso si la cancelaron o si el reclamo venció y lo tomó otro lote. */
async function holdsClaim(item: BatchItem, claimedAt: Date): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: campaignRecipient.id })
    .from(campaignRecipient)
    .innerJoin(campaign, eq(campaign.id, campaignRecipient.campaignId))
    .where(
      and(
        eq(campaignRecipient.id, item.recipientId),
        eq(campaignRecipient.status, "PENDING"),
        eq(campaignRecipient.claimedAt, claimedAt),
        eq(campaign.status, "SENDING"),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Cómo queda un destinatario: lo que respondió el envío, por qué se omite, o `null` si no se pudo intentar. */
type Settlement = CampaignReceipt | { skip: SendSkipReason } | null;

async function settleRecipient(item: BatchItem, outcome: Settlement, now: Date): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockCampaignRow(tx, item.campaignId);
    if (!row) {
      return;
    }
    const update = tx.update(campaignRecipient);
    const recipient = eq(campaignRecipient.id, item.recipientId);
    // Solo si sigue pendiente: una omisión o un fallo del lote no pisa una cancelación.
    const stillPending = and(recipient, eq(campaignRecipient.status, "PENDING"));
    if (!outcome) {
      await update.set({ status: "FAILED" }).where(stillPending);
    } else if ("skip" in outcome) {
      await update.set({ status: "SKIPPED", skipReason: outcome.skip }).where(stillPending);
    } else {
      // Lo que respondió el proveedor manda, también sobre una cancelación que llegó con el correo
      // en vuelo.
      await update
        .set({
          status: outcome.status,
          skipReason: null,
          messageId: outcome.messageId,
          sentAt: outcome.sentAt,
        })
        .where(recipient);
    }
    await refreshCounters(tx, row, now);
  });
}

/**
 * El proveedor rechazó un correo por cuota: escribe el corte y suelta lo que el lote tenía reclamado
 * y sin enviar, para el primer lote que salga cuando el corte termine.
 */
async function cutBatch(
  rest: BatchItem[],
  claimedAt: Date,
  deferral: CampaignDeferral,
): Promise<void> {
  await markCampaignQuotaExhausted(deferral, claimedAt);
  const byCampaign = new Map<string, string[]>();
  for (const item of rest) {
    byCampaign.set(item.campaignId, [...(byCampaign.get(item.campaignId) ?? []), item.recipientId]);
  }
  for (const [campaignId, recipientIds] of byCampaign) {
    await getDb().transaction(async (tx) => {
      await lockCampaignRow(tx, campaignId);
      await tx
        .update(campaignRecipient)
        .set({ claimedAt: null })
        .where(
          and(
            inArray(campaignRecipient.id, recipientIds),
            eq(campaignRecipient.status, "PENDING"),
            eq(campaignRecipient.claimedAt, claimedAt),
          ),
        );
    });
  }
}

interface BatchContext {
  committees: Map<string, string[]>;
  semester: string;
  /** La plantilla de cada campaña del lote. */
  templates: Map<string, Awaited<ReturnType<typeof getTemplate>>>;
}

async function loadBatchContext(batch: BatchItem[]): Promise<BatchContext> {
  const personIds = [...new Set(batch.map((item) => item.personId))];
  const campaignIds = [...new Set(batch.map((item) => item.campaignId))];
  const [committees, term, campaigns] = await Promise.all([
    loadCommitteeIndex(personIds),
    getCurrentTerm(),
    getDb().select().from(campaign).where(inArray(campaign.id, campaignIds)),
  ]);
  const templates: BatchContext["templates"] = new Map();
  for (const row of campaigns) {
    templates.set(row.id, await getTemplate(row.templateId));
  }
  return { committees, semester: term?.code ?? "", templates };
}

/** El correo de un destinatario, o cómo queda si no hay nada que enviarle. */
async function prepareEmail(
  { personId, campaignId }: BatchItem,
  context: BatchContext,
): Promise<{ email: CampaignEmail } | { settlement: Settlement }> {
  // La persona como está ahora y no como estaba al reclamar: un lote puede durar minutos.
  const [refs, consents] = await Promise.all([
    listMailingRefs([personId]),
    listLiveConsentHolders([personId], "COMMUNICATIONS"),
  ]);
  const ref = refs.get(personId);
  const template = context.templates.get(campaignId);
  if (!ref || !template) {
    return { settlement: null };
  }
  const eligibility = sendEligibility({
    ...ref,
    hasCommunicationsConsent: consents.has(personId),
  });
  if (!eligibility.ok) {
    // Si su correo ya había salido y quedó registrado, manda ese registro.
    const recorded = await recordedCampaignEmail(personId, campaignId);
    return { settlement: recorded ?? { skip: eligibility.reason } };
  }
  // El enlace de baja se pide recién acá: a quien se omite no se le vuelve a crear la fila de
  // preferencias que comms le borró al salir o al anonimizarse (ADR-030).
  const token = await ensureUnsubscribeToken(personId);
  const base = getEnv().APP_URL.replace(/\/$/, "");
  const unsubscribeUrl = token ? `${base}/baja/${token}` : null;
  const { subject, text, html } = renderEmail(
    template,
    valuesFor(ref, context.committees.get(personId) ?? [], context.semester),
    unsubscribeUrl,
  );
  return {
    email: {
      personId,
      campaignId,
      to: eligibility.address,
      subject,
      text,
      html,
      ...(unsubscribeUrl
        ? {
            headers: {
              "List-Unsubscribe": `<${base}/api/baja/${token}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          }
        : {}),
    },
  };
}

/**
 * Reclama hasta `limit` destinatarios, las campañas más antiguas primero. Visita todas las que están en
 * curso aunque el lote ya esté lleno o haya un corte vigente: a esas no les reclama a nadie, pero cierra
 * la que se quedó sin pendientes (ADR-116).
 */
async function claimBatch(limit: number, now: Date): Promise<BatchItem[]> {
  const [quota, cut] = await Promise.all([campaignQuota(), campaignQuotaCut(now)]);
  const room = cut ? 0 : limit;
  const sending = await getDb()
    .select({ id: campaign.id })
    .from(campaign)
    .where(eq(campaign.status, "SENDING"))
    .orderBy(asc(campaign.startedAt), asc(campaign.id));
  const batch: BatchItem[] = [];
  for (const row of sending) {
    batch.push(...(await claimRecipients(row.id, room - batch.length, now, quota)));
  }
  return batch;
}

/** Manda hasta `limit` correos pendientes y responde cuántos salieron. */
export async function processCampaignBatch(limit: number, now = new Date()): Promise<number> {
  const batch = await claimBatch(limit, now);
  if (batch.length === 0) {
    return 0;
  }
  const context = await loadBatchContext(batch);
  let sent = 0;
  for (const [position, item] of batch.entries()) {
    if (!(await holdsClaim(item, now))) {
      continue;
    }
    const prepared = await prepareEmail(item, context);
    if ("settlement" in prepared) {
      await settleRecipient(item, prepared.settlement, now);
      continue;
    }
    const { email } = prepared;
    // Si el envío no se puede registrar, el lote se detiene acá: seguir sería mandar a ciegas.
    const receipt = await sendCampaignEmail(email, now);
    if (receipt.status === "DEFERRED") {
      const rest = batch.slice(position);
      const { provider, error, reason } = receipt;
      logger.warn(
        { provider, error, reason, released: rest.length },
        "campañas: el proveedor rechazó por cuota, lo pendiente espera a que termine el corte",
      );
      await cutBatch(rest, now, receipt);
      break;
    }
    await settleRecipient(item, receipt, now);
    if (receipt.status !== "SENT") {
      continue;
    }
    // El centro de avisos guarda lo que se le envió (ADR-166), una vez por campaña.
    await recordInbox(item.personId, {
      kind: "CAMPAIGN",
      title: email.subject,
      body: email.text,
      href: null,
      dedupeKey: `campaign:${item.campaignId}`,
    });
    if (!receipt.recovered) {
      sent += 1;
    }
  }
  return sent;
}

/** Un tick del programado `campaigns`: arranca las vencidas y manda un lote. */
export async function runCampaignTick(
  now = new Date(),
): Promise<{ started: number; sent: number }> {
  const started = await startDueCampaigns(now);
  const limit = await requireConfig("campaigns.perMinute");
  const sent = await processCampaignBatch(limit, now);
  if (started > 0 || sent > 0) {
    logger.info({ started, sent }, "campañas: tick");
  }
  return { started, sent };
}
