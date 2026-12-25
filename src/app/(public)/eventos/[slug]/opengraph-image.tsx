import { getPublishedEvent } from "@/modules/events";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { recordImage } from "../../_ui/og";
import { isSlug } from "../../_ui/slug";

// Lee la base: nunca se prerrenderiza (ADR-033).
export const dynamic = "force-dynamic";

export const alt = t("T-314", { título: t("T-304") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const evento = isSlug(slug) ? await getPublishedEvent(slug) : null;
  return recordImage(
    evento && {
      key: evento.slug,
      eyebrow: t("T-304"),
      titulo: evento.name,
      subtitulo: evento.summary,
    },
  );
}
