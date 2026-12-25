import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { pageImage } from "./_ui/og";

// Imagen para compartir del inicio: solo textos del inventario, así se prerrenderiza en el build.

export const alt = t("T-314", { título: t("T-002") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return pageImage("azul", "T-002", "T-003");
}
