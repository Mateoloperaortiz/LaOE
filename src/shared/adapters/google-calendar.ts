import { getEnv } from "@/env";
import { type GoogleTransport, googleToken, guardedInit, realTransport } from "./google-auth";
import { signJwt } from "./jwt";

// Google Calendar de la junta (ADR-197): usa la cuenta de servicio de Google Wallet sobre un
// calendario compartido con ella. Sin ese calendario o sin la cuenta, la sincronización queda
// apagada.

const API_URL = "https://www.googleapis.com/calendar/v3/calendars/";

interface GoogleCalendarTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  status?: "confirmed" | "tentative" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleCalendarTime;
  end?: GoogleCalendarTime;
  updated?: string;
  htmlLink?: string;
  extendedProperties?: { private?: Record<string, string> };
}

export type GoogleCalendarEventBody = Omit<GoogleCalendarEvent, "id" | "updated" | "htmlLink">;

export class GoogleCalendarError extends Error {
  constructor(
    readonly code: "NOT_CONFIGURED" | "SIGNING_FAILED" | "UNREACHABLE" | "REJECTED",
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "GoogleCalendarError";
  }
}

const defaultTransport = realTransport("Google Calendar");
let transport = defaultTransport;

export function isGoogleCalendarConfigured(): boolean {
  const env = getEnv();
  return Boolean(
    env.GOOGLE_CALENDAR_JUNTA_ID && env.GOOGLE_WALLET_SA_EMAIL && env.GOOGLE_WALLET_SA_KEY_BASE64,
  );
}

/** Para las pruebas: un transporte falso y un caché de token limpio. */
export function setGoogleCalendarTransport(next: GoogleTransport | null): void {
  transport = next ?? defaultTransport;
  accessToken.forget();
}

function signClaims(claims: object): string {
  const { GOOGLE_WALLET_SA_KEY_BASE64: key, GOOGLE_WALLET_SA_EMAIL: iss } = getEnv();
  if (!key) throw new GoogleCalendarError("NOT_CONFIGURED", "Google Calendar sin configurar");
  try {
    return signJwt("RS256", key, { iss, ...claims });
  } catch {
    throw new GoogleCalendarError(
      "SIGNING_FAILED",
      "No se pudo firmar el token de Google Calendar",
    );
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await transport(url, guardedInit(init));
  } catch {
    // No reenviar mensajes que puedan llevar el token o el cuerpo.
    throw new GoogleCalendarError("UNREACHABLE", "Google Calendar no respondió dentro del plazo");
  }
}

const accessToken = googleToken({
  scope: "https://www.googleapis.com/auth/calendar.events",
  signClaims,
  send,
  rejection: ({ status }) =>
    new GoogleCalendarError("REJECTED", "Google no entregó el token", status),
  assumedLifetime: 3600,
});

function calendarUrl(path: string, query?: URLSearchParams): string {
  const id = getEnv().GOOGLE_CALENDAR_JUNTA_ID;
  if (!id || !isGoogleCalendarConfigured()) {
    throw new GoogleCalendarError("NOT_CONFIGURED", "Google Calendar sin configurar");
  }
  return `${API_URL}${encodeURIComponent(id)}/events${path}${query ? `?${query}` : ""}`;
}

async function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  const response = await send(url, {
    method,
    headers: {
      Authorization: `Bearer ${await accessToken.get()}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const parsed = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, body: parsed };
}

function expectOk(result: { status: number; body: unknown }): GoogleCalendarEvent {
  if (result.status < 200 || result.status >= 300) {
    throw new GoogleCalendarError("REJECTED", "Google Calendar rechazó el pedido", result.status);
  }
  return result.body as GoogleCalendarEvent;
}

export async function insertCalendarEvent(
  event: GoogleCalendarEventBody,
): Promise<GoogleCalendarEvent> {
  return expectOk(await call("POST", calendarUrl(""), event));
}

export async function patchCalendarEvent(
  id: string,
  event: GoogleCalendarEventBody,
): Promise<GoogleCalendarEvent> {
  return expectOk(await call("PATCH", calendarUrl(`/${encodeURIComponent(id)}`), event));
}

/** Borrar lo que ya no existe allá no es un error. */
export async function deleteCalendarEvent(id: string): Promise<void> {
  const result = await call("DELETE", calendarUrl(`/${encodeURIComponent(id)}`));
  if (result.status === 404 || result.status === 410) return;
  expectOk(result);
}

interface CalendarEventsList {
  events: GoogleCalendarEvent[];
  /** `false` si se llegó al tope de páginas y quedaron eventos sin leer en la ventana. */
  complete: boolean;
}

/**
 * Los eventos que cambiaron desde `updatedMin` dentro de la ventana, con los borrados, página por
 * página. Los recurrentes llegan expandidos en sus instancias.
 */
export async function listCalendarEvents(params: {
  timeMin: Date;
  timeMax: Date;
  updatedMin?: Date | undefined;
}): Promise<CalendarEventsList> {
  const events: GoogleCalendarEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const query = new URLSearchParams({
      singleEvents: "true",
      showDeleted: "true",
      maxResults: "250",
      timeMin: params.timeMin.toISOString(),
      timeMax: params.timeMax.toISOString(),
      ...(params.updatedMin ? { updatedMin: params.updatedMin.toISOString() } : {}),
      ...(pageToken ? { pageToken } : {}),
    });
    const result = await call("GET", calendarUrl("", query));
    if (result.status !== 200) {
      throw new GoogleCalendarError(
        "REJECTED",
        "Google Calendar rechazó la lectura",
        result.status,
      );
    }
    const body = result.body as { items?: GoogleCalendarEvent[]; nextPageToken?: string };
    events.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return { events, complete: !pageToken };
}
