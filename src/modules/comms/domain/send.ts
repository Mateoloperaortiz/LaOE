import { createHash } from "node:crypto";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type Executor, SYSTEM_ACTOR } from "@/db/tx";
import { getEnv } from "@/env";
import { getConfig, readConfigNow, reviseConfig } from "@/modules/system";
import {
  createMailTransports,
  type MailMessage,
  type MailTransport,
  type MailTransports,
  QuotaExceededError,
  type QuotaReason,
} from "@/shared/adapters/mail";
import { logger } from "@/shared/log";
import { message } from "../schema";
import { findRecordedMessage, type RecordedMessage, recordMessage } from "./messages";
import {
  campaignCeiling,
  chooseRoute,
  latestQuotaCut,
  providerDayStart,
  type QuotaCut,
  quotaCutFor,
  quotaCutInEffect,
  quotaCutReplaces,
  readQuotaCut,
  storeQuotaCut,
  withoutAddresses,
} from "./pure";
import { unlessAnonymized } from "./unless-anonymized";

// Correo transaccional (OTP, puntos, recordatorios): Resend con desbordamiento automático a SES,
// y cada envío queda registrado en `message` con el proveedor por el que salió (ADR-023).

/** Lo que arma quien llama. La clave del proveedor no es suya: sale de la clave del registro. */
type OutgoingMail = Omit<MailMessage, "idempotencyKey">;

interface TransactionalEmail extends OutgoingMail {
  personId: string;
}

export interface SendReceipt {
  status: "SENT" | "FAILED";
  provider: string;
  providerId: string | null;
  error: string | null;
}

let transports: MailTransports | undefined;

function getTransports(): MailTransports {
  if (!transports) {
    const env = getEnv();
    transports = createMailTransports({
      mailer: env.MAILER,
      from: env.EMAIL_FROM,
      resendApiKey: env.RESEND_API_KEY,
      awsRegion: env.AWS_REGION,
    });
  }
  return transports;
}

/** Solo para pruebas: reemplaza los transportes (undefined vuelve a los del entorno). */
export function setMailTransportsForTests(replacement: MailTransports | undefined): void {
  transports = replacement;
}

/**
 * Correos que ese proveedor aceptó hoy, transaccionales y de campaña por igual. «Hoy» es el día del
 * proveedor, que no es el de la zona de la app (ADR-121).
 */
export async function sentTodayVia(
  provider: string,
  now: Date,
  db: Executor = getDb(),
): Promise<number> {
  const since = providerDayStart(now);
  const [row] = await db
    .select({ n: count() })
    .from(message)
    .where(
      and(eq(message.provider, provider), eq(message.status, "SENT"), gte(message.sentAt, since)),
    );
  return row?.n ?? 0;
}

async function attempt(transport: MailTransport, mail: MailMessage): Promise<SendReceipt> {
  const { id } = await transport.send(mail);
  return { status: "SENT", provider: transport.name, providerId: id, error: null };
}

/**
 * El texto del error de un proveedor, sin las direcciones que nombre. El error entero no se registra:
 * su mensaje y su traza traen ese mismo texto sin filtrar.
 */
function providerErrorText(error: unknown): string {
  return withoutAddresses(error instanceof Error ? error.message : String(error));
}

function failed(transport: MailTransport, error: unknown): SendReceipt {
  return {
    status: "FAILED",
    provider: transport.name,
    providerId: null,
    error: providerErrorText(error),
  };
}

/** Lo más largo que Resend admite como clave de idempotencia. */
const PROVIDER_KEY_MAX = 256;

/**
 * La clave de idempotencia ante el proveedor (ADR-116): la misma en cada intento, para que descarte el
 * reenvío de un correo que aceptó y no se alcanzó a registrar. Lleva el host de `APP_URL` porque dos
 * entornos pueden compartir la cuenta del proveedor.
 */
function providerKey(personId: string, dedupeKey: string): string {
  const key = `${new URL(getEnv().APP_URL).host}/${dedupeKey}/${personId}`;
  return key.length <= PROVIDER_KEY_MAX ? key : createHash("sha256").update(key).digest("hex");
}

/**
 * Deja el intento en `message` con el proveedor ya de vuelta: mientras el correo viaja no se ocupa una
 * conexión, y de quien se anonimizó entretanto no queda nada (ADR-120). `null` si no lo escribió.
 */
async function recordAttempt(
  email: { personId: string; subject: string; campaignId?: string },
  receipt: SendReceipt,
  dedupeKey: string | null,
  sentAt: Date | null,
): Promise<string | null> {
  const { personId, subject, campaignId } = email;
  const { status, provider, providerId, error } = receipt;
  const messageId = await unlessAnonymized(personId, (tx) =>
    recordMessage(
      {
        personId,
        channel: "EMAIL",
        kind: campaignId ? "CAMPAIGN" : "TRANSACTIONAL",
        campaignId: campaignId ?? null,
        subject,
        status,
        provider,
        providerId,
        error,
        dedupeKey,
        sentAt,
      },
      tx,
    ),
  );
  if (status === "FAILED") {
    // A la persona se la nombra por su id, no por su dirección: este aviso también lo dispara quien
    // pide un código sin sesión con el correo de un miembro (ADR-114).
    logger.error(
      { personId, provider, error },
      campaignId ? "correo de campaña no enviado" : "correo no enviado",
    );
  }
  return messageId;
}

/** Por Resend mientras le quede cupo del día; si se le agota, por el de desbordamiento. */
async function attemptWithOverflow(mail: MailMessage, now: Date): Promise<SendReceipt> {
  const { primary, overflow } = getTransports();
  if (!overflow) {
    return attempt(primary, mail).catch((error) => failed(primary, error));
  }
  const route = chooseRoute(
    await sentTodayVia(primary.name, now),
    getEnv().RESEND_DAILY_LIMIT,
    true,
  );
  if (route === "primary") {
    try {
      return await attempt(primary, mail);
    } catch (error) {
      if (!(error instanceof QuotaExceededError)) {
        return failed(primary, error);
      }
      logger.warn(
        { error: providerErrorText(error) },
        "correo: cuota de Resend agotada, sale por SES",
      );
    }
  }
  return attempt(overflow, mail).catch((error) => failed(overflow, error));
}

interface TransactionalOptions {
  /**
   * Con clave, un segundo intento para la misma persona no vuelve a mandar y responde con lo que dejó
   * registrado el primero, sea un envío o un rechazo; y el correo lleva su clave de idempotencia.
   */
  dedupeKey?: string;
}

export async function sendTransactionalEmail(
  email: TransactionalEmail,
  now = new Date(),
  { dedupeKey }: TransactionalOptions = {},
): Promise<SendReceipt> {
  if (dedupeKey) {
    const recorded = await findRecordedMessage(email.personId, dedupeKey);
    if (recorded) {
      const { status, provider, providerId, error } = recorded;
      return { status, provider, providerId, error };
    }
  }
  // El tipo no deja que quien llama pase la clave del proveedor; si aun así viene en el objeto, no viaja.
  const { idempotencyKey: _slipped, ...outgoing } = email as MailMessage;
  const mail: MailMessage = dedupeKey
    ? { ...outgoing, idempotencyKey: providerKey(email.personId, dedupeKey) }
    : outgoing;
  const receipt = await attemptWithOverflow(mail, now);
  await recordAttempt(
    { personId: email.personId, subject: email.subject },
    receipt,
    dedupeKey ?? null,
    receipt.status === "SENT" ? now : null,
  );
  return receipt;
}

// Campañas (ADR-038): siempre por el transporte de desbordamiento cuando existe; si no, por el
// primario. Cuando salen por Resend comparten su cupo diario con lo transaccional y le dejan un margen.

function campaignTransport(): MailTransport {
  const { primary, overflow } = getTransports();
  return overflow ?? primary;
}

/** El proveedor por el que salen las campañas: el del cupo y el del corte. */
export function campaignProvider(): string {
  return campaignTransport().name;
}

/** El cupo del día de ese proveedor, o `null` si acá no lleva uno: solo lo lleva Resend. */
export function campaignDailyLimit(): number | null {
  return campaignProvider() === "resend" ? getEnv().RESEND_DAILY_LIMIT : null;
}

export interface CampaignQuota {
  /** El proveedor por el que salen las campañas, que es el del cupo. */
  provider: string;
  /** Con cuántos correos salidos hoy por ese proveedor una campaña ya no manda otro. */
  ceiling: number;
}

/** El cupo que rige hoy para las campañas, o `null` si salen por un transporte sin cupo diario. */
export async function campaignQuota(): Promise<CampaignQuota | null> {
  const limit = campaignDailyLimit();
  if (limit === null) {
    return null;
  }
  return {
    provider: campaignProvider(),
    ceiling: campaignCeiling(limit, await getConfig("campaigns.transactionalReserve")),
  };
}

/** La clave de `AppConfig` donde queda el corte por cuota, con su causa. */
const QUOTA_CUT_KEY = "campaigns.quotaCut";

/**
 * Donde lo dejaban las versiones anteriores a ADR-116, como una fecha sola. Se lee para que ese corte
 * siga rigiendo, y nunca se escribe.
 */
const LEGACY_QUOTA_CUT_KEY = "campaigns.quotaExhaustedAt";

/**
 * El corte guardado que rige, esté vigente o no. `fresh` lee la base y no la caché: es para quien lo
 * muestra o lo va a reemplazar.
 */
export async function storedQuotaCut(options: { fresh: boolean }): Promise<QuotaCut | null> {
  const timeZone = getEnv().APP_TIMEZONE;
  const [stored, legacy] = options.fresh
    ? await Promise.all([readConfigNow(QUOTA_CUT_KEY), readConfigNow(LEGACY_QUOTA_CUT_KEY)])
    : await Promise.all([getConfig(QUOTA_CUT_KEY), getConfig(LEGACY_QUOTA_CUT_KEY)]);
  return latestQuotaCut(readQuotaCut(stored, timeZone), readQuotaCut(legacy, timeZone));
}

/** El corte que a esa hora detiene los lotes, tenga o no el proveedor un cupo diario que contar acá. */
export async function campaignQuotaCut(now: Date): Promise<QuotaCut | null> {
  return quotaCutInEffect(await storedQuotaCut({ fresh: false }), campaignProvider(), now);
}

/** Cambia el corte guardado bajo el candado de su clave: `decide` recibe el que rige y responde el nuevo. */
export async function reviseQuotaCut(
  actor: Actor,
  decide: (current: QuotaCut | null) => QuotaCut | undefined,
): Promise<void> {
  const timeZone = getEnv().APP_TIMEZONE;
  // Fuera del candado: esta versión no lo escribe. Lo reemplaza el que queda en la clave de hoy, con su
  // misma hora o una posterior.
  const legacy = readQuotaCut(await readConfigNow(LEGACY_QUOTA_CUT_KEY), timeZone);
  await reviseConfig(actor, QUOTA_CUT_KEY, (stored) => {
    const cut = decide(latestQuotaCut(readQuotaCut(stored, timeZone), legacy));
    return cut && storeQuotaCut(cut);
  });
}

/** Escribe el corte de un rechazo por cuota; uno vigente no se acorta. */
export async function markCampaignQuotaExhausted(
  deferral: CampaignDeferral,
  at: Date,
): Promise<void> {
  const cut = quotaCutFor(deferral, at, getEnv().APP_TIMEZONE);
  await reviseQuotaCut(SYSTEM_ACTOR, (current) =>
    quotaCutReplaces(current, cut) ? cut : undefined,
  );
}

export interface CampaignEmail extends TransactionalEmail {
  campaignId: string;
}

export interface CampaignReceipt extends SendReceipt {
  messageId: string | null;
  sentAt: Date | null;
  /** El resultado sale de un registro que ya existía: el lote no lo cuenta como enviado por él. */
  recovered: boolean;
}

/**
 * El proveedor no aceptó el correo por cuota. No es un rechazo de ese correo: no deja registro,
 * porque uno con la clave de la campaña dejaría a la persona sin él, y su destinatario sigue
 * pendiente.
 */
export interface CampaignDeferral {
  status: "DEFERRED";
  provider: string;
  error: string;
  /** La causa del rechazo, que decide cuánto dura el corte. */
  reason: QuotaReason;
  /** Lo que el proveedor pidió esperar, si fue una ráfaga y lo dijo. */
  retryAfterMs: number | null;
}

const campaignDedupeKey = (campaignId: string): string => `campaign:${campaignId}`;

function receiptOf(record: RecordedMessage): CampaignReceipt {
  return {
    status: record.status,
    provider: record.provider,
    providerId: record.providerId,
    error: record.error,
    messageId: record.id,
    sentAt: record.sentAt,
    recovered: true,
  };
}

/** Lo que ya quedó registrado de esa campaña para esa persona, si su correo ya salió o fue rechazado. */
export async function recordedCampaignEmail(
  personId: string,
  campaignId: string,
): Promise<CampaignReceipt | null> {
  const record = await findRecordedMessage(personId, campaignDedupeKey(campaignId));
  return record ? receiptOf(record) : null;
}

/**
 * Si ya hay un registro de esa campaña para esa persona no envía nada y responde con él (ADR-115). Si el
 * proveedor rechaza por cuota no registra nada y responde que queda para después. No corre dentro de
 * una transacción: mientras el proveedor responde no hay conexión ocupada.
 */
export async function sendCampaignEmail(
  email: CampaignEmail,
  now = new Date(),
): Promise<CampaignReceipt | CampaignDeferral> {
  const dedupeKey = campaignDedupeKey(email.campaignId);
  const before = await recordedCampaignEmail(email.personId, email.campaignId);
  if (before) {
    return before;
  }
  const transport = campaignTransport();
  let receipt: SendReceipt;
  try {
    receipt = await attempt(transport, {
      ...email,
      idempotencyKey: providerKey(email.personId, dedupeKey),
    });
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      return {
        status: "DEFERRED",
        provider: transport.name,
        error: providerErrorText(error),
        reason: error.reason,
        retryAfterMs: error.retryAfterMs,
      };
    }
    receipt = failed(transport, error);
  }
  const sentAt = receipt.status === "SENT" ? now : null;
  const messageId = await recordAttempt(email, receipt, dedupeKey, sentAt);
  if (messageId === null) {
    // Otro lote lo registró mientras este enviaba. Si no hay ningún registro es que la persona se
    // anonimizó: sigue con lo que respondió el proveedor.
    const winner = await findRecordedMessage(email.personId, dedupeKey);
    if (winner) {
      return receiptOf(winner);
    }
  }
  return { ...receipt, messageId, sentAt, recovered: false };
}
