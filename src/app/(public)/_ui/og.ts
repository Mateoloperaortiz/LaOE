import type { CartelVariante } from "@/shared/brand";
import { ogResponse, varianteDe } from "@/shared/brand/og";
import { type CopyCode, t } from "@/shared/copy";

/** La imagen para compartir de una pantalla fija del portal: solo textos del inventario. */
export function pageImage(variante: CartelVariante, titulo: CopyCode, subtitulo: CopyCode) {
  return ogResponse({
    variante,
    eyebrow: t("T-036"),
    titulo: t(titulo),
    subtitulo: t(subtitulo),
    pie: t("T-031"),
  });
}

/** La de algo guardado en la base, con el color que le toca a su `key`; un 404 si no existe. */
export function recordImage(
  record: { key: string; eyebrow: string; titulo: string; subtitulo: string | null } | null,
) {
  if (!record) return new Response("No existe", { status: 404 });
  const { key, subtitulo, ...rest } = record;
  return ogResponse({
    ...rest,
    variante: varianteDe(key),
    ...(subtitulo ? { subtitulo } : {}),
    pie: t("T-031"),
  });
}
