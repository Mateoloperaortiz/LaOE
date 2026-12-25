import { getEnv } from "@/env";

/** Una dirección completa del sitio: `path` empieza por `/`; sin él, el origen sin barra final. */
export function siteUrl(path = ""): string {
  return getEnv().APP_URL.replace(/\/$/, "") + path;
}
