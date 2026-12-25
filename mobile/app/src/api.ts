import { fetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import type { MobileScreen } from "../../../src/shared/mobile-screen";
import { t } from "./copy";
import { casaOrigin, isLocalRoute, signedStorageUrl } from "./routes";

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
const sessionHeader = () => (cookie ? { Cookie: `oe_sesion=${cookie}` } : undefined);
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

/** El error de la casa; si la sesión enviada ya no vale, la olvida y avisa. */
async function rejection(res: Response, sentCookie: string | null) {
  const { error, path } = await res.json().catch(() => ({}));
  if (res.status === 401 && sentCookie && sentCookie === cookie) {
    await forget();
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
        ...sessionHeader(),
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
    headers: { ...sessionHeader(), Accept: "text/event-stream" },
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
} from "../../../src/shared/mobile-screen";
export async function hasSession() {
  await restore();
  return cookie !== null;
}

const downloads =
  /^\/api\/(?:documentos\/[^/]+\/pdf|piezas\/[^/]+|retos\/evidencia\/[^/]+|contratos\/[^/]+\/[^/]+|mis-datos|wallet\/(?:apple|google)|ics\/mi-agenda\.ics)(?:\?|$)/;
const extensions: Record<string, string> = {
  "application/json": "json",
  "application/pdf": "pdf",
  "text/calendar": "ics",
  "application/vnd.apple.pkpass": "pkpass",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/** Pide la descarga a la casa con la sesión; si responde con una URL firmada, la abre sin credenciales. */
export async function openFile(path: string) {
  if (!isLocalRoute(path) || !downloads.test(path)) throw new Error(t("T-032"));
  await restore();
  const res = await fetch(origin + path, {
    credentials: "omit",
    redirect: "manual",
    headers: sessionHeader(),
  });
  if (res.status >= 300 && res.status < 400) {
    const { Linking } = await import("react-native");
    await Linking.openURL(signedLocation(path, res.headers.get("location")));
    return;
  }
  if (!res.ok) throw new ApiError(res.status, t("T-033"));
  await shareDownload(path, res);
}
function signedLocation(path: string, location: string | null) {
  if (path === "/api/wallet/apple") throw new Error(t("T-1216"));
  if (path === "/api/wallet/google") {
    if (!location || !/^https:\/\/pay\.google\.com\/gp\/v\/save\/[A-Za-z0-9_.-]+$/.test(location))
      throw new Error(t("T-1208"));
  } else if (!location || !/^https:\/\//.test(location)) throw new Error(t("T-032"));
  return location;
}
async function shareDownload(path: string, res: Response) {
  const type = res.headers.get("content-type")?.split(";")[0];
  const isPass = type === "application/vnd.apple.pkpass";
  if (path === "/api/wallet/apple" && !isPass) throw new Error(t("T-1216"));
  if (!type || !extensions[type]) throw new Error(t("T-032"));
  const [{ File, Paths }, sharing, { randomUUID }] = await Promise.all([
    import("expo-file-system"),
    import("expo-sharing"),
    import("expo-crypto"),
  ]);
  const file = new File(Paths.cache, `Mi-OE-${randomUUID()}.${extensions[type]}`);
  try {
    file.write(new Uint8Array(await res.arrayBuffer()));
    if (isPass) await presentPass(file.uri);
    else await sharing.shareAsync(file.uri, { mimeType: type });
  } finally {
    if (file.exists) file.delete();
  }
}
async function presentPass(uri: string) {
  try {
    const wallet = await import("./appleWallet");
    if (await wallet.presentPass(uri)) return;
  } catch {}
  throw new Error(t("T-1216"));
}

/** Los bytes de imagen los descarga y decodifica la vista nativa. La cookie solo viaja a la casa. */
export async function imageSource(
  path: string,
  signal: AbortSignal,
): Promise<import("expo-image").ImageSource> {
  if (!isLocalRoute(path)) throw new Error(t("T-032"));
  if (/^\/logos\/committees\/[a-z0-9-]+\.svg$/.test(path)) return { uri: origin + path };
  const match = /^\/api\/(fotos|media)\/[a-z0-9]{10,40}(?:\?w=[1-9]\d{0,3})?$/.exec(path);
  if (!match) throw new Error(t("T-032"));
  await restore();
  const headers = { Accept: "image/*", ...sessionHeader() };
  // La galería privada transmite un WebP y vuelve a autorizar cada lectura.
  if (match[1] === "fotos") return { uri: origin + path, headers };
  const result = await fetch(origin + path, {
    headers,
    credentials: "omit",
    redirect: "manual",
    signal,
  });
  const location = result.headers.get("location");
  if (result.status < 300 || result.status >= 400 || !location)
    throw new ApiError(result.status, t("T-033"));
  const uri = signedStorageUrl(location, origin);
  if (!uri) throw new Error(t("T-032"));
  return { uri };
}
/** Los formatos y el peso que recibe la casa; lo que el teléfono no informe se deja pasar. */
export function acceptsImage(type: string | undefined, bytes: number | undefined) {
  return (
    (!type || ["image/jpeg", "image/png", "image/webp"].includes(type)) &&
    (bytes === undefined || (bytes >= 5120 && bytes <= 5 * 1024 * 1024))
  );
}
type Asset = import("expo-image-picker").ImagePickerAsset;
async function uploadImage(asset: Asset, purpose: "photo" | "evidence") {
  const { File } = await import("expo-file-system");
  const file = new File(asset.uri);
  const size = file.size;
  const type = asset.mimeType || file.type;
  if (!type || !acceptsImage(type, size)) throw new Error(t("T-419"));
  const metadata = {
    filename: asset.fileName || file.name,
    visibility: "PRIVATE",
    purpose: "photo",
  };
  const photo = purpose === "photo";
  const signed = await request<{ url: string; fields: Record<string, string>; key: string }>(
    photo ? "/api/media/presign" : "/api/retos/evidencia/presign",
    { method: "POST", body: { ...(photo ? metadata : {}), byteSize: size, contentType: type } },
  );
  const target = signedStorageUrl(signed.url, origin);
  if (!target) throw new Error(t("T-363"));
  const parts = new FormData();
  for (const [key, value] of Object.entries(signed.fields)) parts.append(key, value);
  parts.append("file", file, metadata.filename);
  const uploaded = await fetch(target, {
    method: "POST",
    body: parts,
    credentials: "omit",
    redirect: "error",
  });
  if (!uploaded.ok) throw new Error(t("T-363"));
  if (!photo) return signed.key;
  return (
    await request<{ id: string }>("/api/media/confirm", {
      method: "POST",
      body: { ...metadata, key: signed.key },
    })
  ).id;
}
export const uploadPhoto = (asset: Asset) => uploadImage(asset, "photo");
export const uploadEvidence = (asset: Asset) => uploadImage(asset, "evidence");
