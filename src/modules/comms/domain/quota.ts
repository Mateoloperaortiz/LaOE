import { and, count, eq, inArray, isNotNull, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type Executor, SYSTEM_ACTOR } from "@/db/tx";
import { getEnv } from "@/env";
import { getConfig, readConfigNow, resetConfig, reviseConfig, writeConfig } from "@/modules/system";
import type { QuotaReason } from "@/shared/adapters/mail-values";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { campaign, campaignRecipient } from "../schema";
import {
  campaignCeiling,
  campaignRoom,
  latestQuotaCut,
  providerDayEnd,
  type QuotaCut,
  quotaCutFor,
  quotaCutInEffect,
  quotaCutReplaces,
  readQuotaCut,
  storeQuotaCut,
  transactionalReserve,
} from "./quota-pure";
import { type CampaignDeferral, campaignProvider, sentTodayVia } from "./send";

// El cupo de correo de las campañas (ADR-115, ADR-116): cuánto cabe hoy, el corte que deja un rechazo
// del proveedor, lo que de eso muestran las pantallas y los comandos de un ADMIN.

const RESERVE_KEY = "campaigns.transactionalReserve";

/** El cupo del día del proveedor de las campañas, o `null` si acá no lleva uno: solo lo lleva Resend. */
function campaignDailyLimit(): number | null {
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
    ceiling: campaignCeiling(limit, await getConfig(RESERVE_KEY)),
  };
}

/** Destinatarios reclamados y sin resultado de las campañas en curso, según la condición del reclamo. */
export async function countClaimed(db: Executor, claim: SQL): Promise<number> {
  return db.$count(
    campaignRecipient,
    and(
      eq(campaignRecipient.status, "PENDING"),
      claim,
      inArray(
        campaignRecipient.campaignId,
        db.select({ id: campaign.id }).from(campaign).where(eq(campaign.status, "SENDING")),
      ),
    ),
  );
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
async function storedQuotaCut(options: { fresh: boolean }): Promise<QuotaCut | null> {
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
async function reviseQuotaCut(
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

/** Con qué alcance se opera el cupo de correo: hoy solo existe el de ADMIN (ADR-112). */
type QuotaScope = { by: "ADMIN" };

/** Comprueba en ejecución lo que el tipo promete: cualquier otra cosa se rechaza antes de leer nada. */
function assertQuotaScope(actor: Actor, scope: QuotaScope): void {
  const by: unknown = (scope as { by?: unknown } | undefined)?.by;
  const personId: unknown = (actor as { personId?: unknown } | undefined)?.personId;
  if (by !== "ADMIN" || typeof personId !== "string" || personId.length === 0) {
    throw new DomainError(t("T-032"));
  }
}

/** La cuenta del cupo del día de las campañas, como la hace el lote (ADR-115). */
interface DailyQuotaStatus {
  /** El cupo del día del proveedor. */
  limit: number;
  /** El margen que rige para lo transaccional: el fijado o el de por defecto. */
  reserve: number;
  /** Con cuántos correos salidos hoy por el proveedor una campaña ya no manda otro. */
  ceiling: number;
  /** Lo que el proveedor aceptó hoy, transaccional y de campaña. */
  sentToday: number;
  /** Lo que algún lote tiene reclamado y sin resultado: ya tiene su lugar reservado. */
  claimed: number;
  /** Cuántos correos de campaña caben todavía hoy. */
  room: number;
  /** Cuándo vuelve a empezar la cuenta: cuando el proveedor empieza su día siguiente (ADR-121). */
  resetsAt: Date;
}

export interface CampaignQuotaStatus {
  /** El proveedor por el que salen hoy las campañas. */
  provider: string;
  /** El margen fijado en la configuración, o `null` si rige el de por defecto. */
  reserveSetting: number | null;
  /** La cuenta del día, o `null` si ese proveedor no lleva un cupo del día acá. */
  daily: DailyQuotaStatus | null;
  /** El corte por cuota que a esta hora detiene los lotes, o `null`. */
  cut: QuotaCut | null;
}

/**
 * Para mostrar: lee la configuración de la base y no de la caché, y cuenta sin el candado del cupo, así
 * que un lote que reclama en ese instante puede no estar contado todavía.
 */
export async function getCampaignQuotaStatus(now = new Date()): Promise<CampaignQuotaStatus> {
  const provider = campaignProvider();
  const limit = campaignDailyLimit();
  const [reserveSetting, storedCut] = await Promise.all([
    readConfigNow(RESERVE_KEY),
    storedQuotaCut({ fresh: true }),
  ]);
  const cut = quotaCutInEffect(storedCut, provider, now);
  if (limit === null) {
    return { provider, reserveSetting, daily: null, cut };
  }
  const [sentToday, claimed] = await Promise.all([
    sentTodayVia(provider, now),
    countClaimed(getDb(), isNotNull(campaignRecipient.claimedAt)),
  ]);
  const ceiling = campaignCeiling(limit, reserveSetting);
  return {
    provider,
    reserveSetting,
    daily: {
      limit,
      reserve: transactionalReserve(limit, reserveSetting),
      ceiling,
      sentToday,
      claimed,
      room: campaignRoom(ceiling, sentToday, claimed),
      resetsAt: providerDayEnd(now),
    },
    cut,
  };
}

/**
 * Lo que detiene a los pendientes de una campaña en curso: un corte del proveedor, un margen que cubre
 * todo el cupo, el cupo de hoy sin lugar, o con lugar solo para una parte (ADR-120).
 */
export type CampaignHold =
  | { by: "CUT"; provider: string; reason: QuotaReason; until: Date }
  | { by: "RESERVE" }
  | { by: "ROOM"; until: Date }
  | { by: "PARTIAL"; fits: number; waiting: number; until: Date };

/**
 * `inFlight` son los pendientes que un lote ya tiene reclamados: su lugar está descontado de `room`,
 * así que salen hoy y no compiten por lo que queda. El lugar es de todas las campañas en curso: con
 * más de una, lo que le toca a esta puede ser menos de lo que dice.
 */
function holdOf(
  status: CampaignQuotaStatus,
  pending: number,
  inFlight: number,
): CampaignHold | null {
  if (status.cut) {
    const { provider, reason, until } = status.cut;
    return { by: "CUT", provider, reason, until };
  }
  if (status.daily === null) {
    return null;
  }
  const { room, ceiling, resetsAt } = status.daily;
  if (room > 0) {
    const waiting = pending - inFlight - room;
    return waiting > 0
      ? { by: "PARTIAL", fits: pending - waiting, waiting, until: resetsAt }
      : null;
  }
  return ceiling === 0 ? { by: "RESERVE" } : { by: "ROOM", until: resetsAt };
}

interface CampaignBacklog {
  /** Destinatarios de la campaña que siguen pendientes. */
  pending: number;
  /** Qué los detiene, a todos o a una parte, o `null` si salen en los próximos lotes o no queda ninguno. */
  hold: CampaignHold | null;
}

/** Cuántos destinatarios le faltan a una campaña y qué los detiene a esa hora. */
export async function getCampaignBacklog(
  campaignId: string,
  now = new Date(),
): Promise<CampaignBacklog> {
  const [row] = await getDb()
    .select({ n: count(), claimed: count(campaignRecipient.claimedAt) })
    .from(campaignRecipient)
    .where(
      and(eq(campaignRecipient.campaignId, campaignId), eq(campaignRecipient.status, "PENDING")),
    );
  const pending = row?.n ?? 0;
  if (pending === 0) {
    return { pending, hold: null };
  }
  return { pending, hold: holdOf(await getCampaignQuotaStatus(now), pending, row?.claimed ?? 0) };
}

/** Un margen igual o mayor que el cupo es válido: no deja salir ninguna campaña. */
export async function setTransactionalReserveAs(
  actor: Actor & { personId: string },
  scope: QuotaScope,
  value: number,
): Promise<void> {
  assertQuotaScope(actor, scope);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError(t("T-3235"), "reserve");
  }
  await writeConfig(actor, RESERVE_KEY, value);
}

/** Vuelve al margen por defecto y responde si había uno fijado. */
export async function resetTransactionalReserveAs(
  actor: Actor & { personId: string },
  scope: QuotaScope,
): Promise<boolean> {
  assertQuotaScope(actor, scope);
  return resetConfig(actor, RESERVE_KEY);
}

/**
 * Levanta el corte vigente adelantándole el final a este momento, y responde si había uno. Lo mira y
 * lo levanta bajo el candado de la clave: si mientras tanto un lote escribe otro rechazo, uno de los
 * dos decide después del otro.
 */
export async function liftCampaignQuotaCutAs(
  actor: Actor & { personId: string },
  scope: QuotaScope,
  now = new Date(),
): Promise<boolean> {
  assertQuotaScope(actor, scope);
  const provider = campaignProvider();
  let lifted = false;
  await reviseQuotaCut(actor, (current) => {
    const cut = quotaCutInEffect(current, provider, now);
    if (cut === null) {
      return undefined;
    }
    lifted = true;
    return { ...cut, until: now };
  });
  return lifted;
}
