import { getPublishedEdition } from "@/modules/events";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { recordImage } from "../../../_ui/og";
import { isSlug } from "../../../_ui/slug";

// Lee la base: nunca se prerrenderiza (ADR-033).
export const dynamic = "force-dynamic";

export const alt = t("T-314", { título: t("T-304") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string; edicion: string }>;
}) {
  const { slug, edicion: edicionSlug } = await params;
  const edicion =
    isSlug(slug) && isSlug(edicionSlug) ? await getPublishedEdition(slug, edicionSlug) : null;
  return recordImage(
    edicion && {
      key: edicion.id,
      eyebrow: edicion.event.name,
      titulo: edicion.name,
      subtitulo: [formatDateRange(edicion.startsAt, edicion.endsAt), edicion.location]
        .filter(Boolean)
        .join(" · "),
    },
  );
}
