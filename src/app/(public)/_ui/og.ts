import type { CartelVariant } from "@/shared/brand";
import { ogResponse, variantFor } from "@/shared/brand/og";
import { type CopyCode, t } from "@/shared/copy";

/** La imagen para compartir de una pantalla fija del portal: solo textos del inventario. */
export function pageImage(variant: CartelVariant, title: CopyCode, subtitle: CopyCode) {
  return ogResponse({
    variant,
    eyebrow: t("T-036"),
    titulo: t(title),
    subtitulo: t(subtitle),
    footer: t("T-031"),
  });
}

/** La de algo guardado en la base, con el color que le toca a su `key`; un 404 si no existe. */
export function recordImage(
  record: { key: string; eyebrow: string; title: string; subtitle: string | null } | null,
) {
  if (!record) return new Response("No existe", { status: 404 });
  return ogResponse({
    variant: variantFor(record.key),
    eyebrow: record.eyebrow,
    titulo: record.title,
    ...(record.subtitle ? { subtitulo: record.subtitle } : {}),
    footer: t("T-031"),
  });
}
