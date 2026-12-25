import type { MetadataRoute } from "next";
import { getEnv } from "@/env";
import { siteUrl } from "@/shared/lib/site-url";

// Solo producción indexa (ADR-033). Se fuerza dinámico para que `next build` no lo fije con el
// entorno del build.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const env = getEnv();
  if (!env.PUBLIC_INDEXING) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/app", "/api", "/ingresar", "/a/", "/marca"],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
