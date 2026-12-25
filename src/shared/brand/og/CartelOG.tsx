import { ImageResponse } from "next/og";
import type { CartelVariant } from "../Cartel";
import { feedVariant } from "../feed";
import { isotypeSvg, ogFonts } from "./fonts";

// Cartel tipográfico para las imágenes para compartir (ADR-033): la misma pieza que el Cartel de la
// web, con estilos en línea porque Satori no entiende Tailwind ni SVG anidado ni texturas.

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

const PALETTE: Record<CartelVariant, { background: string; ink: string; accent: string }> = {
  paper: { background: "#f6f6f6", ink: "#001f3e", accent: "#94b6f0" },
  azul: { background: "#94b6f0", ink: "#001f3e", accent: "#001f3e" },
  amarillo: { background: "#ffd84b", ink: "#001f3e", accent: "#ff881b" },
  naranja: { background: "#ff881b", ink: "#001f3e", accent: "#ffd84b" },
  navy: { background: "#001f3e", ink: "#f6f6f6", accent: "#ffd84b" },
};

/** Variante determinista para un identificador, siguiendo la rotación del feed. */
export function variantFor(seed: string): CartelVariant {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003;
  }
  return feedVariant(hash);
}

/** El isotipo como silueta del color dado (la web lo usa como máscara, así que todo relleno es tinta). */
function isotypeDataUri(color: string): string {
  const svg = isotypeSvg.replace(/fill:\s*#[0-9a-fA-F]{3,6}/g, `fill: ${color}`);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function titleSize(title: string): number {
  if (title.length > 48) return 68;
  if (title.length > 30) return 88;
  if (title.length > 18) return 112;
  return 136;
}

interface CartelOGProps {
  variant: CartelVariant;
  eyebrow: string;
  title: string;
  subtitle?: string;
  footer: string;
}

function CartelOG({ variant, eyebrow, title: titulo, subtitle: subtitulo, footer }: CartelOGProps) {
  const palette = PALETTE[variant];
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        backgroundColor: palette.background,
        color: palette.ink,
        fontFamily: "Plus Jakarta Sans",
        position: "relative",
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: Satori solo entiende img con data URI */}
      <img
        alt=""
        src={isotypeDataUri(palette.ink)}
        width={560}
        height={560}
        style={{ position: "absolute", right: -120, bottom: -150, opacity: 0.12 }}
      />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          fontSize: 24,
          fontWeight: 600,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
        }}
      >
        <div style={{ width: 18, height: 18, backgroundColor: palette.accent, display: "flex" }} />
        <span>{eyebrow}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 960 }}>
        <div
          style={{
            fontFamily: "Sofia Sans Extra Condensed",
            fontWeight: 900,
            fontSize: titleSize(titulo),
            lineHeight: 0.95,
            textTransform: "uppercase",
            display: "flex",
          }}
        >
          {titulo}
        </div>
        {subtitulo ? (
          <div style={{ fontSize: 30, lineHeight: 1.3, display: "flex", maxWidth: 900 }}>
            {subtitulo}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 22,
          fontWeight: 600,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          opacity: 0.85,
        }}
      >
        {footer}
      </div>
    </div>
  );
}

export function ogResponse(props: CartelOGProps): ImageResponse {
  return new ImageResponse(<CartelOG {...props} />, {
    ...OG_SIZE,
    fonts: [
      { name: "Sofia Sans Extra Condensed", data: ogFonts.display, weight: 900, style: "normal" },
      { name: "Plus Jakarta Sans", data: ogFonts.sans, weight: 600, style: "normal" },
    ],
    headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
  });
}
