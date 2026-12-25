import type { NotificationKind } from "@/domain-events/comms";

// Reglas de comunicaciones sin I/O (ADR-023, ADR-038).

type Route = "primary" | "overflow";

/** Resend mientras el contador del día esté por debajo del límite; desde ahí, SES. */
export function chooseRoute(sentTodayViaPrimary: number, dailyLimit: number): Route {
  return sentTodayViaPrimary >= dailyLimit ? "overflow" : "primary";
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
