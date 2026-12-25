import { fetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import type { MobileScreen } from "@/shared/mobile-screen";
import { t } from "./copy";
import { casaOrigin, isLocalRoute } from "./routes";

export const origin = casaOrigin(process.env.EXPO_PUBLIC_CASA_ORIGIN);
const sessionKey = `oe.session.${origin.replace(/[^A-Za-z0-9.-]/g, "_")}`;
const keychainOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let cookie: string | null = null;
let restoration: Promise<void> | undefined;
const listeners = new Set<() => void>();

export function onSessionExpired(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
function restore() {
  restoration ??= SecureStore.getItemAsync(sessionKey, keychainOptions)
    .then((value) => {
      cookie = value;
    })
    .catch((error) => {
      restoration = undefined;
      throw error;
    });
  return restoration;
}
const cookieHeader = () => (cookie ? { Cookie: `oe_sesion=${cookie}` } : undefined);
export async function sessionHeader() {
  await restore();
  return cookieHeader();
}
async function forget() {
  cookie = null;
  await SecureStore.deleteItemAsync(sessionKey, keychainOptions);
}
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly path?: string,
  ) {
    super(message);
  }
}
/** La casa respondió que no; lo demás es incierto y se puede reintentar. */
export const isRefusal = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status < 500;
/** Lo que estaba en pantalla ya no es para esta sesión. */
export const lostAccess = ({ status }: ApiError) => [401, 403, 404, 428].includes(status);
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : t("T-033");
type Options = {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /** Solo el ingreso: guarda la sesión que responde la casa, en el equipo o solo en memoria. */
  remember?: boolean;
};
const jsonRoutes = ["/api/media/presign", "/api/media/confirm", "/api/retos/evidencia/presign"];

/**
 * El error de la casa; si la sesión enviada ya no vale, la olvida y avisa.
 * Sin cookie también avisa: el llavero pudo fallar al borrarla y nadie se enteró.
 */
async function rejection(res: Response, sentCookie: string | null) {
  const { error, path } = await res.json().catch(() => ({}));
  if (res.status === 401 && sentCookie === cookie) {
    if (cookie) await forget();
    for (const notify of listeners) notify();
  }
  return new ApiError(res.status, typeof error === "string" ? error : t("T-033"), path);
}
async function keepSession(res: Response, remember: boolean) {
  const token = /(?:^|,\s*)oe_sesion=([a-zA-Z0-9._~+/-]+)(?:;|$)/i.exec(
    res.headers.get("set-cookie") ?? "",
  )?.[1];
  if (!token) throw new Error(t("T-033"));
  if (remember) await SecureStore.setItemAsync(sessionKey, token, keychainOptions);
  else await SecureStore.deleteItemAsync(sessionKey, keychainOptions);
  cookie = token;
}
const failureText = { GET: "T-033", POST: "T-3252", DELETE: "T-3263" } as const;

export async function request<T>(
  path: string,
  { method = "GET", body, signal, remember }: Options = {},
): Promise<T> {
  if (!isLocalRoute(path) || !(path.startsWith("/api/mobile/") || jsonRoutes.includes(path)))
    throw new Error(t("T-032"));
  await restore();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel);
  const timer = setTimeout(cancel, 25000);
  try {
    const sentCookie = cookie;
    const res = await fetch(origin + path, {
      method,
      headers: {
        Accept: "application/json",
        ...cookieHeader(),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      // Con "omit" los dos transportes nativos apagan su propio almacén de cookies: solo viaja la del llavero.
      credentials: "omit",
      signal: controller.signal,
    });
    if (!res.ok) throw await rejection(res, sentCookie);
    if (remember !== undefined) await keepSession(res, remember);
    if (method === "DELETE" && path === "/api/mobile/session") await forget();
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError || signal?.aborted) throw err;
    throw new Error(t(failureText[method]));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
export const loadScreen = (path: string, signal: AbortSignal) =>
  request<MobileScreen>(`/api/mobile/screen?path=${encodeURIComponent(path)}`, { signal });
/** Corre un comando de la casa, que responde a dónde seguir. */
export const runCommand = (id: string, values: Record<string, string>) =>
  request<{ href: string }>("/api/mobile/action", { method: "POST", body: { id, values } });

/** Los votos llegan por el mismo flujo que consume la asamblea en la web. */
export async function watchAssembly(
  id: string,
  signal: AbortSignal,
  onSnapshot: (snapshot: string) => void,
) {
  if (!/^[a-z0-9-]{1,64}$/.test(id)) throw new Error(t("T-032"));
  await restore();
  if (signal.aborted || !cookie) return;
  const res = await fetch(`${origin}/api/asambleas/${id}/vivo`, {
    credentials: "omit",
    redirect: "error",
    signal,
    headers: { ...cookieHeader(), Accept: "text/event-stream" },
  });
  if (!res.ok || !res.body) throw new ApiError(res.status, t("T-033"));
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (!signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += decoder.decode(chunk.value, { stream: true });
      let split = pending.indexOf("\n\n");
      while (split !== -1) {
        const frame = pending.slice(0, split);
        pending = pending.slice(split + 2);
        const data = frame.split("\n").find((line) => line.startsWith("data: "));
        if (data) onSnapshot(data.slice(6));
        split = pending.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}
export type LoginMethod = "password" | "requestCode" | "code";
export function login(method: LoginMethod, email: string, secret: string, remember: boolean) {
  return request("/api/mobile/session", {
    method: "POST",
    body: {
      method,
      email,
      ...(method === "password" && { password: secret, remember }),
      ...(method === "code" && { code: secret, remember }),
    },
    remember: method === "requestCode" ? undefined : remember,
  });
}
export type Grant = { kind: "ACTIVATION" | "RECOVERY"; name: string };
export function inspectGrant(token: string, signal: AbortSignal) {
  return request<Grant>("/api/mobile/activation", {
    method: "POST",
    body: { method: "inspect", token },
    signal,
  });
}
export function activateGrant(token: string, password: string, confirmation: string) {
  return request("/api/mobile/activation", {
    method: "POST",
    body: { method: "activate", token, password, confirmation },
    remember: true,
  });
}
export type Member = {
  personId: string;
  name: string;
  firstName: string;
  email: string;
  access: "MEMBER" | "ALUMNI";
  membershipStatus: string;
  isAdmin: boolean;
  canAccessAdmin?: boolean;
  hasConsent: boolean;
};
export type {
  MobileAction as Command,
  MobileField as ScreenField,
  MobileRow as Row,
  MobileScreen as Screen,
  MobileSection as Section,
} from "@/shared/mobile-screen";
export async function hasSession() {
  await restore();
  return cookie !== null;
}
