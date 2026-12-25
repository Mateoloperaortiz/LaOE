const localHosts = new Set(["localhost", "127.0.0.1", "10.0.2.2"]);
function isCasaUrl(url: URL, origin: string) {
  if (url.username || url.password) return false;
  const api = new URL(origin);
  if (api.username || api.password) return false;
  if (url.protocol === "https:") return api.protocol === "https:" && api.origin === url.origin;
  return (
    url.protocol === "http:" &&
    api.protocol === "http:" &&
    localHosts.has(url.hostname) &&
    localHosts.has(api.hostname) &&
    url.port === api.port
  );
}
export function casaOrigin(configured?: string): string {
  const value = new URL(configured ?? "https://oeeafit.com");
  if (
    value.pathname !== "/" ||
    value.search ||
    value.hash ||
    value.username ||
    value.password ||
    (value.protocol !== "https:" && !(value.protocol === "http:" && localHosts.has(value.hostname)))
  ) {
    throw new Error("EXPO_PUBLIC_CASA_ORIGIN debe ser un origen HTTPS o del simulador local.");
  }
  return value.origin;
}

/** La firma ya determina el destino. HTTP solo sirve al almacén del simulador local. */
export function signedStorageUrl(raw: string, origin: string): string | null {
  try {
    const asset = new URL(raw);
    const api = new URL(origin);
    const local =
      api.protocol === "http:" &&
      localHosts.has(api.hostname) &&
      asset.protocol === "http:" &&
      localHosts.has(asset.hostname);
    if (asset.username || asset.password || asset.hash || !(asset.protocol === "https:" || local))
      return null;
    return asset.href;
  } catch {
    return null;
  }
}

export function isLocalRoute(path: unknown): path is string {
  if (
    typeof path !== "string" ||
    !/^\/(?!\/)/.test(path) ||
    /[\\#]/.test(path) ||
    [...path].some((character) => character.charCodeAt(0) < 32)
  )
    return false;
  try {
    const local = new URL(path, "https://casa.local");
    return local.origin === "https://casa.local" && local.pathname === path.split("?")[0];
  } catch {
    return false;
  }
}

export function attendanceRoute(raw: string, origin: string): string | null {
  try {
    const parsed = new URL(raw.trim(), origin);
    const allowed = isCasaUrl(parsed, origin) && !parsed.hash;
    const match = /^\/a\/([a-z0-9]{10})\/?$/.exec(parsed.pathname);
    if (!allowed || !match || (parsed.search && !/^\?c=\d{6}$/.test(parsed.search))) return null;
    return `/a/${match[1]}${parsed.search}`;
  } catch {
    return null;
  }
}

export type VerifiedDestination = { kind: "screen" | "activation"; value: string };
export function verifiedDestination(raw: string, origin: string): VerifiedDestination | null {
  const sport = /^mioe:\/\/deportes(?:\/([a-z0-9]{1,64}))?$/.exec(raw);
  if (sport) return { kind: "screen", value: `/app/deportes${sport[1] ? `/${sport[1]}` : ""}` };
  // El esquema personalizado admite destinos sin secretos. El enlace de acceso
  // llega por HTTPS, donde el sistema operativo puede verificar quién firma la aplicación.
  if (raw.startsWith("mioe://a/")) {
    const path = attendanceRoute(`${origin}/a/${raw.slice("mioe://a/".length)}`, origin);
    return path ? { kind: "screen", value: path } : null;
  }
  try {
    const url = new URL(raw);
    if (!isCasaUrl(url, origin)) return null;
    const grant = /^\/activar\/([A-Za-z0-9_-]{43})\/?$/.exec(url.pathname);
    if (grant && !url.search && !url.hash) return { kind: "activation", value: grant[1] };
    const attendance = attendanceRoute(raw, origin);
    if (attendance) return { kind: "screen", value: attendance };
    const path = url.pathname + url.search;
    return /^\/app(?:\/|$)/.test(url.pathname) && isLocalRoute(path)
      ? { kind: "screen", value: path }
      : null;
  } catch {
    return null;
  }
}

/** Los avisos de la casa llevan normalmente una ruta relativa. Un enlace absoluto verifica el mismo origen. */
export function notificationRoute(raw: unknown, origin: string): string | null {
  if (typeof raw !== "string") return null;
  let path = raw;
  if (!isLocalRoute(path)) {
    try {
      const url = new URL(path);
      if (!isCasaUrl(url, origin) || url.hash) return null;
      path = url.pathname + url.search;
    } catch {
      return null;
    }
  }
  if (path.startsWith("/a/")) return attendanceRoute(path, origin);
  return isLocalRoute(path) && /^\/(?:app|admin)(?:\/|\?|$)/.test(path) ? path : null;
}
