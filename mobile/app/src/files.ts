import { fetch } from "expo/fetch";
import { ApiError, origin, request, sessionHeader } from "./api";
import { t } from "./copy";
import { isLocalRoute, signedStorageUrl } from "./routes";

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
  const res = await fetch(origin + path, {
    credentials: "omit",
    redirect: "manual",
    headers: await sessionHeader(),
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
  const headers = { Accept: "image/*", ...(await sessionHeader()) };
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
