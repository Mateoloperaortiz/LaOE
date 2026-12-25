import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { pageImage } from "../_ui/og";

export const alt = t("T-314", { título: t("T-301") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return pageImage("amarillo", "T-301", "T-007");
}
