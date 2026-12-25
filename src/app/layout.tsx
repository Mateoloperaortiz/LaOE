import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { getEnv } from "@/env";
import { fontDisplay, fontSans } from "@/shared/brand";
import { THEME_STORAGE_KEY } from "@/shared/brand/theme";
import { t } from "@/shared/copy";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const env = getEnv();
  return {
    metadataBase: new URL(env.APP_URL),
    title: { default: t("T-001"), template: `%s · ${t("T-001")}` },
    description: t("T-003"),
    openGraph: { siteName: t("T-001"), locale: "es_CO", type: "website" },
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: t("T-1173"), statusBarStyle: "default" },
    // Con `icons` explícitos Next descarta los íconos por archivo: el favicon de `icon.svg` va aquí.
    icons: {
      icon: { url: "/icon.svg", type: "image/svg+xml" },
      apple: "/icons/apple-touch-icon.png",
    },
    ...(env.PUBLIC_INDEXING ? {} : { robots: { index: false, follow: false } }),
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f6" },
    { media: "(prefers-color-scheme: dark)", color: "#001f3e" },
  ],
};

// Aplica el tema guardado antes del primer pintado para evitar el destello.
const savedThemeScript = `(()=>{try{const t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch{}})();`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="es-CO"
      data-scroll-behavior="smooth"
      className={`${fontDisplay.variable} ${fontSans.variable} h-full`}
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: script estático sin datos externos */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: savedThemeScript }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
