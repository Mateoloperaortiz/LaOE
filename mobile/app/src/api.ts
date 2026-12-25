import { fetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { t } from "./copy";
import { casaOrigin, localRoute, signedStorageUrl } from "./routes";

export const origin = casaOrigin(process.env.EXPO_PUBLIC_CASA_ORIGIN);
const sessionKey = "oe.session." + origin.replace(/[^A-Za-z0-9.-]/g, "_");
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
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
  restoration ??= SecureStore.getItemAsync(sessionKey, options)
    .then((value) => {
      cookie = value;
    })
    .catch((error) => {
      restoration = undefined;
      throw error;
    });
  return restoration;
}
async function forget() {
  cookie = null;
  await SecureStore.deleteItemAsync(sessionKey, options);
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
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : t("T-033");
type Options = { method?: "GET" | "POST" | "DELETE"; body?: unknown; signal?: AbortSignal };
async function send<T>(path: string, init: Options = {}, remember?: boolean): Promise<T> {
  if (
    !localRoute(path) ||
    !(
      path.startsWith("/api/mobile/") ||
      ["/api/media/presign", "/api/media/confirm", "/api/retos/evidencia/presign"].includes(path)
    )
  )
    throw new Error(t("T-032"));
  await restore();
  const sentCookie = cookie;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (sentCookie) headers.Cookie = "oe_sesion=" + sentCookie;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  // Both native transports disable their cookie jar for "omit". Only our Keychain/Keystore cookie travels.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (init.signal?.aborted) cancel();
  init.signal?.addEventListener("abort", cancel);
  const timer = setTimeout(cancel, 25000);
  try {
    const res = await fetch(origin + path, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: "error",
      credentials: "omit",
      signal: controller.signal,
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      if (res.status === 401 && sentCookie && sentCookie === cookie) {
        await forget();
        for (const fn of listeners) fn();
      }
      throw new ApiError(
        res.status,
        typeof error.error === "string" ? error.error : t("T-033"),
        error.path,
      );
    }
    if (remember !== undefined) {
      const token = /(?:^|,\s*)oe_sesion=([a-zA-Z0-9._~+/-]+)(?:;|$)/i.exec(
        res.headers.get("set-cookie") ?? "",
      )?.[1];
      if (!token) throw new Error(t("T-033"));
      if (remember) await SecureStore.setItemAsync(sessionKey, token, options);
      else await SecureStore.deleteItemAsync(sessionKey, options);
      cookie = token;
    }
    if (init.method === "DELETE" && path === "/api/mobile/session") await forget();
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError || init.signal?.aborted) throw err;
    throw new Error(
      t(init.method === "DELETE" ? "T-3263" : init.method === "POST" ? "T-3252" : "T-033"),
    );
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", cancel);
  }
}
export function request<T>(path: string, init?: Options) {
  return send<T>(path, init);
}

/** Los votos llegan por el mismo flujo que consume la asamblea en la web. */
export async function watchAssembly(
  id: string,
  signal: AbortSignal,
  onSnapshot: (snapshot: string) => void,
) {
  if (!/^[a-z0-9-]{1,64}$/.test(id)) throw new Error(t("T-032"));
  await restore();
  if (signal.aborted || !cookie) return;
  const res = await fetch(origin + "/api/asambleas/" + id + "/vivo", {
    credentials: "omit",
    redirect: "error",
    signal,
    headers: { Cookie: "oe_sesion=" + cookie, Accept: "text/event-stream" },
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
export function login(
  method: "password" | "requestCode" | "code",
  email: string,
  secret: string,
  remember: boolean,
) {
  return send(
    "/api/mobile/session",
    {
      method: "POST",
      body: {
        method,
        email,
        ...(method === "password"
          ? { password: secret, remember }
          : method === "code"
            ? { code: secret, remember }
            : {}),
      },
    },
    method === "requestCode" ? undefined : remember,
  );
}
export type Grant = { kind: "ACTIVATION" | "RECOVERY"; name: string };
export function inspectGrant(token: string, signal: AbortSignal) {
  return send<Grant>("/api/mobile/activation", {
    method: "POST",
    body: { method: "inspect", token },
    signal,
  });
}
export function activateGrant(token: string, password: string, confirmation: string) {
  return send(
    "/api/mobile/activation",
    { method: "POST", body: { method: "activate", token, password, confirmation } },
    true,
  );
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

/** Resolve private downloads on our origin, then open a signed URL without forwarding credentials. */
export async function openFile(path: string) {
  if (
    !localRoute(path) ||
    !/^\/api\/(?:documentos\/[^/]+\/pdf|piezas\/[^/]+|retos\/evidencia\/[^/]+|contratos\/[^/]+\/[^/]+|mis-datos|wallet\/(?:apple|google)|ics\/mi-agenda\.ics)(?:\?|$)/.test(
      path,
    )
  )
    throw new Error(t("T-032"));
  await restore();
  const res = await fetch(origin + path, {
    credentials: "omit",
    redirect: "manual",
    headers: cookie ? { Cookie: "oe_sesion=" + cookie } : {},
  });
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location");
    if (
      path === "/api/wallet/google" &&
      (!location || !/^https:\/\/pay\.google\.com\/gp\/v\/save\/[A-Za-z0-9_.-]+$/.test(location))
    )
      throw new Error(t("T-1208"));
    if (path === "/api/wallet/apple") throw new Error(t("T-1216"));
    if (!location || !/^https:\/\//.test(location)) throw new Error(t("T-032"));
    const { Linking } = await import("react-native");
    await Linking.openURL(location);
    return;
  }
  if (!res.ok) throw new ApiError(res.status, t("T-033"));
  const type = res.headers.get("content-type")?.split(";")[0];
  if (path === "/api/wallet/apple" && type !== "application/vnd.apple.pkpass")
    throw new Error(t("T-1216"));
  const ext: Record<string, string> = {
    "application/json": "json",
    "application/pdf": "pdf",
    "text/calendar": "ics",
    "application/vnd.apple.pkpass": "pkpass",
    "image/jpeg": "jpg",
    "image/png": "png",
  };
  if (!type || !ext[type]) throw new Error(t("T-032"));
  const [{ File, Paths }, sharing, { randomUUID }] = await Promise.all([
    import("expo-file-system"),
    import("expo-sharing"),
    import("expo-crypto"),
  ]);
  const file = new File(Paths.cache, "Mi-OE-" + randomUUID() + "." + ext[type]);
  try {
    file.write(new Uint8Array(await res.arrayBuffer()));
    if (type === "application/vnd.apple.pkpass") {
      try {
        if (!(await (await import("./appleWallet")).presentPass(file.uri))) throw new Error();
      } catch {
        throw new Error(t("T-1216"));
      }
    } else await sharing.shareAsync(file.uri, { mimeType: type });
  } finally {
    if (file.exists) file.delete();
  }
}

/** Los bytes de imagen los descarga y decodifica la vista nativa. La cookie solo viaja a la casa. */
export async function imageSource(
  path: string,
  signal: AbortSignal,
): Promise<import("expo-image").ImageSource> {
  if (!localRoute(path)) throw new Error(t("T-032"));
  if (/^\/logos\/committees\/[a-z0-9-]+\.svg$/.test(path)) return { uri: origin + path };
  const match = /^\/api\/(fotos|media)\/[a-z0-9]{10,40}(?:\?w=[1-9]\d{0,3})?$/.exec(path);
  if (!match) throw new Error(t("T-032"));
  await restore();
  const headers: Record<string, string> = { Accept: "image/*" };
  if (cookie) headers.Cookie = "oe_sesion=" + cookie;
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
async function uploadImage(
  asset: import("expo-image-picker").ImagePickerAsset,
  purpose: "photo" | "evidence",
) {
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
  const signed = await send<{ url: string; fields: Record<string, string>; key: string }>(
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
    await send<{ id: string }>("/api/media/confirm", {
      method: "POST",
      body: { ...metadata, key: signed.key },
    })
  ).id;
}
export const uploadPhoto = (asset: import("expo-image-picker").ImagePickerAsset) =>
  uploadImage(asset, "photo");
export const uploadEvidence = (asset: import("expo-image-picker").ImagePickerAsset) =>
  uploadImage(asset, "evidence");
