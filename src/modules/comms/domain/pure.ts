import type { NotificationKind } from "@/domain-events/comms";
import type { QuotaReason } from "@/shared/adapters/mail";
import { atHourIn, dateKeyIn, startOfNextDayIn, startOfTodayIn } from "@/shared/lib/dates-pure";

// Reglas de comunicaciones sin I/O (ADR-023, ADR-038).

type Route = "primary" | "overflow";

/** Resend mientras el contador del día esté por debajo del límite; desde ahí, SES. */
export function chooseRoute(
  sentTodayViaPrimary: number,
  dailyLimit: number,
  overflowAvailable: boolean,
): Route {
  if (!overflowAvailable) {
    return "primary";
  }
  return sentTodayViaPrimary >= dailyLimit ? "overflow" : "primary";
}

/** Con cuántos correos salidos hoy por el proveedor una campaña ya no manda otro (ADR-115). */
export function campaignCeiling(dailyLimit: number, reserve: number | null): number {
  return Math.max(0, dailyLimit - transactionalReserve(dailyLimit, reserve));
}

/** El margen que rige: el fijado o, si no hay ninguno, un tercio del cupo hacia arriba. */
export function transactionalReserve(dailyLimit: number, reserve: number | null): number {
  return reserve ?? Math.ceil(dailyLimit / 3);
}

/** Cuántos correos de campaña caben todavía hoy: lo reclamado y sin enviar ya cuenta. */
export function campaignRoom(ceiling: number, sentToday: number, claimed: number): number {
  return Math.max(0, ceiling - sentToday - claimed);
}

// El corte por cuota (ADR-116).

/** Lo que deja escrito un rechazo por cuota: quién rechazó, por qué, la hora del lote y hasta cuándo. */
export interface QuotaCut {
  provider: string;
  reason: QuotaReason;
  at: Date;
  until: Date;
}

/**
 * Como se guarda: con su causa en `campaigns.quotaCut`, o la fecha sola que las versiones anteriores a la
 * regla dejaban en `campaigns.quotaExhaustedAt`.
 */
type StoredQuotaCut = string | { provider: string; reason: QuotaReason; at: string; until: string };

/** Lo que dura el corte por una ráfaga cuando el proveedor no dice cuánto esperar. */
const BURST_CUT_DEFAULT_MINUTES = 15;
/** Una espera más larga que esta no es de una ráfaga: el corte no la sigue más allá. */
const BURST_CUT_MAX_MINUTES = 60;

/**
 * La zona por la que el proveedor cuenta su cupo del día (ADR-121). Resend lo cuenta por día calendario
 * UTC, no por una ventana móvil de 24 horas (su documentación, consultada el 2026-10-10): en Colombia
 * ese día empieza a las 7:00 p. m.
 */
const PROVIDER_DAY_ZONE = "UTC";

/** Cuándo empezó el día del proveedor en que cae ese instante: desde ahí cuenta su cupo del día. */
export function providerDayStart(at: Date): Date {
  return startOfTodayIn(PROVIDER_DAY_ZONE, at);
}

/** Cuándo empieza el día siguiente del proveedor: ahí su cupo del día vuelve a empezar. */
export function providerDayEnd(at: Date): Date {
  return startOfNextDayIn(PROVIDER_DAY_ZONE, at);
}

/** La medianoche del primer día del mes que le sigue a ese instante en la zona dada. */
function startOfNextMonthIn(timeZone: string, at: Date): Date {
  const [year = 0, month = 1] = dateKeyIn(timeZone, at).split("-").map(Number);
  const first =
    month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return atHourIn(timeZone, first, 0);
}

/**
 * Hasta cuándo ningún lote le pide nada al proveedor después de un rechazo por cuota. Una espera que
 * no es un número vale como no dicha: de ella no sale una fecha, y sin fecha no hay corte.
 */
export function quotaCutUntil(
  reason: QuotaReason,
  at: Date,
  timeZone: string,
  retryAfterMs: number | null,
): Date {
  if (reason === "BURST") {
    const minutes =
      typeof retryAfterMs === "number" && !Number.isNaN(retryAfterMs)
        ? Math.min(BURST_CUT_MAX_MINUTES, Math.max(1, Math.ceil(retryAfterMs / 60_000)))
        : BURST_CUT_DEFAULT_MINUTES;
    return new Date(at.getTime() + minutes * 60_000);
  }
  return reason === "MONTHLY" ? startOfNextMonthIn(timeZone, at) : providerDayEnd(at);
}

/** Una causa que no se reconoce corta como el cupo del día. */
export function quotaCutFor(
  rejection: { provider: string; reason: QuotaReason; retryAfterMs: number | null },
  at: Date,
  timeZone: string,
): QuotaCut {
  const reason: QuotaReason =
    rejection.reason === "BURST" || rejection.reason === "MONTHLY" ? rejection.reason : "DAILY";
  return {
    provider: rejection.provider,
    reason,
    at,
    until: quotaCutUntil(reason, at, timeZone, rejection.retryAfterMs),
  };
}

/** El único proveedor que dejó cortes antes de que llevaran su nombre. */
const LEGACY_CUT_PROVIDER = "resend";

/** El corte guardado. La fecha sola de antes se lee como un corte de Resend por el cupo del día. */
export function readQuotaCut(stored: StoredQuotaCut | null, timeZone: string): QuotaCut | null {
  if (stored === null) {
    return null;
  }
  if (typeof stored === "string") {
    return quotaCutFor(
      { provider: LEGACY_CUT_PROVIDER, reason: "DAILY", retryAfterMs: null },
      new Date(stored),
      timeZone,
    );
  }
  return {
    provider: stored.provider,
    reason: stored.reason,
    at: new Date(stored.at),
    until: new Date(stored.until),
  };
}

/** Como queda guardado un corte. */
export function storeQuotaCut(cut: QuotaCut): Exclude<StoredQuotaCut, string> {
  return {
    provider: cut.provider,
    reason: cut.reason,
    at: cut.at.toISOString(),
    until: cut.until.toISOString(),
  };
}

/** El corte, si a esa hora detiene los lotes que salen por ese proveedor. */
export function quotaCutInEffect(
  cut: QuotaCut | null,
  provider: string,
  now: Date,
): QuotaCut | null {
  return cut !== null && cut.provider === provider && now.getTime() < cut.until.getTime()
    ? cut
    : null;
}

/**
 * Un corte no se acorta: ni el rechazo tardío de un lote de ayer ni la ráfaga de uno que venía en vuelo
 * levantan el corte más largo que otro dejó.
 */
export function quotaCutReplaces(stored: QuotaCut | null, next: QuotaCut): boolean {
  return (
    stored === null ||
    stored.provider !== next.provider ||
    stored.until.getTime() < next.until.getTime()
  );
}

/**
 * El que rige entre el corte de la clave de hoy y el que dejó una versión anterior en la suya, que solo
 * cuenta si es más reciente. Con la misma hora rige el de hoy: así queda levantado uno de antes.
 */
export function latestQuotaCut(stored: QuotaCut | null, legacy: QuotaCut | null): QuotaCut | null {
  if (legacy !== null && (stored === null || stored.at.getTime() < legacy.at.getTime())) {
    return legacy;
  }
  return stored;
}

/** Lo que queda donde un texto traía una dirección de correo. */
export const ADDRESS_MARK = "[correo]";

/**
 * Un texto ajeno, como el error de un proveedor, sin direcciones de correo (ADR-114). Se va entero todo
 * tramo sin espacios con una arroba, escrita o codificada: quita de más antes que dejar media dirección.
 */
export function withoutAddresses(text: string): string {
  return text.replace(/\S*(?:@|%40)\S*/gi, ADDRESS_MARK);
}

// Bus de notificaciones: un evento, destinatarios, textos y clave de deduplicación.

// El contrato del pedido vive en la capa neutral de eventos (ADR-084): lo emiten otros módulos.
export {
  NOTIFICATION_MAX_RECIPIENTS,
  type NotificationKind,
  type NotificationRequested,
  notificationRequestedSchema,
} from "@/domain-events/comms";

export interface PreferenceFlags {
  emailCampaigns: boolean;
  pushAnnouncements: boolean;
  pushPoints: boolean;
  pushReminders: boolean;
  pushWordle: boolean;
  pushGamerStreak: boolean;
}

export const DEFAULT_PREFERENCES: PreferenceFlags = {
  emailCampaigns: true,
  pushAnnouncements: true,
  pushPoints: true,
  pushReminders: true,
  pushWordle: true,
  pushGamerStreak: false,
};

/** Qué preferencia gobierna cada tipo de push; lo transaccional llega siempre. */
export function shouldDeliver(kind: NotificationKind, preferences: PreferenceFlags): boolean {
  switch (kind) {
    case "ANNOUNCEMENT":
      return preferences.pushAnnouncements;
    case "POINTS":
      return preferences.pushPoints;
    case "REMINDER":
    case "SURVEY":
      return preferences.pushReminders;
    // Cada aviso diario tiene su interruptor (ADR-074, ADR-131).
    case "WORDLE":
      return preferences.pushWordle;
    case "GAMER_STREAK":
      return preferences.pushGamerStreak;
    case "TRANSACTIONAL":
      return true;
  }
}

/** Vence desde su instante, incluido (ADR-122). Un vencimiento ilegible cuenta como vencido. */
export function notificationExpired(expiresAt: string | undefined, now: Date): boolean {
  if (expiresAt === undefined) {
    return false;
  }
  // Negada y no con `<=`: una fecha ilegible da NaN, y con NaN toda comparación es falsa.
  return !(Date.parse(expiresAt) > now.getTime());
}

/** "Título · cuerpo" del inventario de push (14-copy §6): la primera parte es el título. */
export { splitTitleBody as splitPush } from "@/shared/copy/render";
